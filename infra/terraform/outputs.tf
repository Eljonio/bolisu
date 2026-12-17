output "name_servers" {
  description = "Enter these at the domain registrar"
  value       = one(google_dns_managed_zone.main[*].name_servers)
}
output "ingress_ip" {
  value = google_compute_address.ingress.address
}
output "github_variables" {
  description = "Repository variables for the deploy workflow"
  value = {
    GCP_PROJECT_ID  = var.project_id
    GCP_ZONE        = var.zone
    GCP_PROVIDER    = google_iam_workload_identity_pool_provider.github.name
    GCP_DEPLOYER    = google_service_account.deploy.email
    IMAGE_REGISTRY  = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.images.repository_id}"
    BACKUP_BUCKET   = google_storage_bucket.backups.name
    BACKUP_IDENTITY = google_service_account.backups.email
  }
}
