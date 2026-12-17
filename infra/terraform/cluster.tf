resource "google_service_account" "nodes" {
  account_id   = "bolisu-nodes"
  display_name = "GKE nodes"
  depends_on   = [google_project_service.apis]
}

resource "google_project_iam_member" "nodes" {
  for_each = toset([
    "roles/artifactregistry.reader", "roles/logging.logWriter",
    "roles/monitoring.metricWriter", "roles/monitoring.viewer",
  ])
  project = var.project_id
  role    = each.key
  member  = google_service_account.nodes.member
}

resource "google_container_cluster" "main" {
  name                     = "bolisu"
  location                 = var.zone
  network                  = google_compute_network.main.id
  subnetwork               = google_compute_subnetwork.main.id
  initial_node_count       = 1
  remove_default_node_pool = true
  deletion_protection      = false
  datapath_provider        = "ADVANCED_DATAPATH"

  node_config {
    service_account = google_service_account.nodes.email
    disk_size_gb    = 30
  }
  ip_allocation_policy {
    cluster_secondary_range_name  = "pods"
    services_secondary_range_name = "services"
  }
  private_cluster_config {
    enable_private_nodes   = true
    master_ipv4_cidr_block = "172.16.0.0/28"
  }
  workload_identity_config {
    workload_pool = "${var.project_id}.svc.id.goog"
  }
  release_channel {
    channel = "REGULAR"
  }
}

resource "google_container_node_pool" "main" {
  name       = "main"
  cluster    = google_container_cluster.main.id
  node_count = null
  autoscaling {
    min_node_count = 1
    max_node_count = var.max_nodes
  }
  management {
    auto_repair  = true
    auto_upgrade = true
  }
  node_config {
    machine_type    = var.machine_type
    disk_size_gb    = 30
    disk_type       = "pd-balanced"
    service_account = google_service_account.nodes.email
    oauth_scopes    = ["https://www.googleapis.com/auth/cloud-platform"]
    workload_metadata_config {
      mode = "GKE_METADATA"
    }
    shielded_instance_config {
      enable_secure_boot = true
    }
  }
}

resource "google_artifact_registry_repository" "images" {
  repository_id = "bolisu"
  location      = var.region
  format        = "DOCKER"
  depends_on    = [google_project_service.apis]
  cleanup_policies {
    id     = "keep-recent"
    action = "KEEP"
    most_recent_versions {
      keep_count = 10
    }
  }
  cleanup_policies {
    id     = "delete-old"
    action = "DELETE"
    condition {
      older_than = "604800s"
    }
  }
}
