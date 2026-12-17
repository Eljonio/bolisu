resource "helm_release" "database_operator" {
  name             = "cloudnative-pg"
  chart            = "cloudnative-pg"
  repository       = "https://cloudnative-pg.github.io/charts"
  version          = "0.30.0"
  namespace        = "cnpg-system"
  create_namespace = true
}

resource "kubernetes_namespace_v1" "app" {
  for_each = toset(["dev", "prod"])
  metadata { name = each.key }
}

# GitHub Actions proves which environment it runs in with a token that lives for minutes.
# The role is bound per namespace, so a dev run cannot touch prod.
resource "kubernetes_cluster_role_v1" "deployer" {
  metadata { name = "bolisu-deployer" }
  rule {
    api_groups = ["*"]
    resources  = ["*"]
    verbs      = ["*"]
  }
}

resource "kubernetes_role_binding_v1" "deployer" {
  for_each = kubernetes_namespace_v1.app
  metadata {
    name      = "github-deployer"
    namespace = each.value.metadata[0].name
  }
  role_ref {
    api_group = "rbac.authorization.k8s.io"
    kind      = "ClusterRole"
    name      = kubernetes_cluster_role_v1.deployer.metadata[0].name
  }
  subject {
    api_group = "rbac.authorization.k8s.io"
    kind      = "User"
    name      = "github:repo:${var.github_repository}:environment:${each.key}"
  }
}
