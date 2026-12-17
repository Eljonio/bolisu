locals {
  charts = {
    cert-manager = {
      repository = "https://charts.jetstack.io", version = "v1.21.3"
      values     = { crds = { enabled = true } }
    }
    cloudnative-pg = {
      repository = "https://cloudnative-pg.github.io/charts", version = "0.30.0"
      values     = {}
    }
    external-secrets = {
      repository = "https://charts.external-secrets.io", version = "2.15.0"
      values = {
        serviceAccount = { annotations = { "iam.gke.io/gcp-service-account" = google_service_account.secrets.email } }
      }
    }
    traefik = {
      repository = "https://traefik.github.io/charts", version = "43.3.0"
      values = {
        deployment = { replicas = 2 }
        service    = { spec = { loadBalancerIP = google_compute_address.ingress.address, externalTrafficPolicy = "Local" } }
        ports      = { web = { http = { redirections = { entryPoint = { to = "websecure", scheme = "https", permanent = true } } } } }
        tlsOptions = { default = { minVersion = "VersionTLS12", sniStrict = true } }
      }
    }
  }
}

resource "helm_release" "platform" {
  for_each         = local.charts
  name             = each.key
  chart            = each.key
  repository       = each.value.repository
  version          = each.value.version
  namespace        = each.key
  create_namespace = true
  timeout          = 600
  values           = [yamlencode(each.value.values)]
  depends_on       = [google_container_node_pool.main]
}

# The issuer needs cert-manager's CRDs, so it is installed as its own small chart afterwards.
resource "helm_release" "issuer" {
  count      = var.acme_email == "" ? 0 : 1
  name       = "issuer"
  chart      = "${path.module}/../helm/issuer"
  namespace  = "cert-manager"
  values     = [yamlencode({ email = var.acme_email })]
  depends_on = [helm_release.platform]
}

resource "google_service_account" "secrets" {
  account_id = "bolisu-secrets"
  depends_on = [google_project_service.apis]
}

resource "google_service_account_iam_member" "secrets" {
  service_account_id = google_service_account.secrets.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "serviceAccount:${var.project_id}.svc.id.goog[external-secrets/external-secrets]"
  depends_on         = [google_container_cluster.main]
}

# Terraform creates the empty secret. The value is added by a person and never enters the state.
resource "google_secret_manager_secret" "app" {
  for_each  = toset(["dev", "prod"])
  secret_id = "bolisu-${each.key}"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_iam_member" "app" {
  for_each  = google_secret_manager_secret.app
  secret_id = each.value.id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.secrets.member
}

resource "google_storage_bucket" "backups" {
  name                        = "${var.project_id}-backups"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  lifecycle_rule {
    condition { age = 30 }
    action { type = "Delete" }
  }
}

resource "google_service_account" "backups" {
  account_id = "bolisu-backups"
  depends_on = [google_project_service.apis]
}

resource "google_storage_bucket_iam_member" "backups" {
  for_each = toset(["roles/storage.objectAdmin", "roles/storage.legacyBucketReader"])
  bucket   = google_storage_bucket.backups.name
  role     = each.key
  member   = google_service_account.backups.member
}

resource "google_service_account_iam_member" "backups" {
  for_each           = toset(["dev", "prod"])
  service_account_id = google_service_account.backups.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "serviceAccount:${var.project_id}.svc.id.goog[${each.key}/bolisu-db]"
  depends_on         = [google_container_cluster.main]
}
