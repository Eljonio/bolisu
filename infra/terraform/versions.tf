terraform {
  required_version = ">= 1.10"
  # State and its lock live in the cluster, encrypted at rest by k3s.
  backend "kubernetes" {
    secret_suffix = "bolisu"
    namespace     = "kube-system"
  }
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 3.3"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 3.0"
    }
  }
}

# CLOUDFLARE_API_TOKEN, KUBE_CONFIG_PATH and TF_VAR_* come from the environment.
provider "cloudflare" {}
provider "kubernetes" {}
provider "helm" {}
