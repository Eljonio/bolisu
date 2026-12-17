resource "google_project_service" "apis" {
  for_each = toset([
    "artifactregistry", "cloudresourcemanager", "compute", "container",
    "dns", "iam", "iamcredentials", "secretmanager", "sts",
  ])
  service            = "${each.key}.googleapis.com"
  disable_on_destroy = false
}

resource "google_compute_network" "main" {
  name                    = "bolisu"
  auto_create_subnetworks = false
  depends_on              = [google_project_service.apis]
}

resource "google_compute_subnetwork" "main" {
  name                     = "bolisu"
  network                  = google_compute_network.main.id
  ip_cidr_range            = "10.10.0.0/20"
  private_ip_google_access = true
  secondary_ip_range {
    range_name    = "pods"
    ip_cidr_range = "10.20.0.0/16"
  }
  secondary_ip_range {
    range_name    = "services"
    ip_cidr_range = "10.30.0.0/20"
  }
}

# Nodes have no public addresses, so outgoing calls leave through NAT.
resource "google_compute_router" "main" {
  name    = "bolisu"
  network = google_compute_network.main.id
}

resource "google_compute_router_nat" "main" {
  name                               = "bolisu"
  router                             = google_compute_router.main.name
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "ALL_SUBNETWORKS_ALL_IP_RANGES"
}

resource "google_compute_address" "ingress" {
  name       = "bolisu-ingress"
  depends_on = [google_project_service.apis]
}

resource "google_dns_managed_zone" "main" {
  count      = var.domain == "" ? 0 : 1
  name       = "bolisu"
  dns_name   = "${var.domain}."
  depends_on = [google_project_service.apis]
  dnssec_config {
    state = "on"
  }
}

resource "google_dns_record_set" "hosts" {
  for_each     = var.domain == "" ? toset([]) : toset(["", "api.", "dev.", "api-dev.", "obs."])
  managed_zone = google_dns_managed_zone.main[0].name
  name         = "${each.key}${var.domain}."
  type         = "A"
  ttl          = 300
  rrdatas      = [google_compute_address.ingress.address]
}
