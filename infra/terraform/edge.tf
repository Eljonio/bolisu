# The server has no open ports. It calls out to Cloudflare, which serves HTTPS and filters attacks.
resource "cloudflare_zone" "main" {
  account = { id = var.cloudflare_account_id }
  name    = var.domain
}

resource "cloudflare_zone_setting" "main" {
  for_each = {
    always_use_https = "on"
    min_tls_version  = "1.2"
    tls_1_3          = "on"
    ssl              = "strict"
  }
  zone_id    = cloudflare_zone.main.id
  setting_id = each.key
  value      = each.value
}

resource "cloudflare_zero_trust_tunnel_cloudflared" "main" {
  account_id = var.cloudflare_account_id
  name       = "bolisu"
  config_src = "cloudflare"
}

locals {
  web = "http://traefik.kube-system:80"
  hosts = {
    (var.domain)            = local.web
    "api.${var.domain}"     = local.web
    "dev.${var.domain}"     = local.web
    "api-dev.${var.domain}" = local.web
    "obs.${var.domain}"     = local.web
    "cluster.${var.domain}" = "https://kubernetes.default:443"
  }
}

resource "cloudflare_zero_trust_tunnel_cloudflared_config" "main" {
  account_id = var.cloudflare_account_id
  tunnel_id  = cloudflare_zero_trust_tunnel_cloudflared.main.id
  config = {
    ingress = concat(
      [for host, service in local.hosts : {
        hostname = host
        service  = service
        origin_request = {
          ca_pool = startswith(service, "https") ? "/var/run/secrets/kubernetes.io/serviceaccount/ca.crt" : null
        }
      }],
      [{ service = "http_status:404" }],
    )
  }
}

resource "cloudflare_dns_record" "main" {
  for_each = local.hosts
  zone_id  = cloudflare_zone.main.id
  name     = each.key
  type     = "CNAME"
  content  = "${cloudflare_zero_trust_tunnel_cloudflared.main.id}.cfargotunnel.com"
  proxied  = true
  ttl      = 1
}

data "cloudflare_zero_trust_tunnel_cloudflared_token" "main" {
  account_id = var.cloudflare_account_id
  tunnel_id  = cloudflare_zero_trust_tunnel_cloudflared.main.id
}

resource "kubernetes_namespace_v1" "edge" {
  metadata { name = "edge" }
}

resource "kubernetes_secret_v1" "tunnel" {
  metadata {
    name      = "tunnel"
    namespace = kubernetes_namespace_v1.edge.metadata[0].name
  }
  data = { token = data.cloudflare_zero_trust_tunnel_cloudflared_token.main.token }
}

resource "kubernetes_deployment_v1" "tunnel" {
  metadata {
    name      = "cloudflared"
    namespace = kubernetes_namespace_v1.edge.metadata[0].name
  }
  spec {
    replicas = 2
    selector { match_labels = { app = "cloudflared" } }
    template {
      metadata { labels = { app = "cloudflared" } }
      spec {
        container {
          name  = "cloudflared"
          image = "cloudflare/cloudflared:2026.11.1"
          args  = ["tunnel", "--no-autoupdate", "--metrics", "0.0.0.0:2000", "run"]
          env {
            name = "TUNNEL_TOKEN"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.tunnel.metadata[0].name
                key  = "token"
              }
            }
          }
          liveness_probe {
            http_get {
              path = "/ready"
              port = 2000
            }
          }
          security_context {
            allow_privilege_escalation = false
            read_only_root_filesystem  = true
            run_as_non_root            = true
            capabilities { drop = ["ALL"] }
          }
          resources {
            requests = { cpu = "25m", memory = "64Mi" }
            limits   = { memory = "256Mi" }
          }
        }
      }
    }
  }
}

output "name_servers" {
  description = "Enter these at the domain registrar"
  value       = cloudflare_zone.main.name_servers
}
