variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account that owns the zone and the tunnel"
}
variable "domain" {
  type        = string
  description = "Registered .kz domain without a subdomain"
  validation {
    condition     = can(regex("^[a-z0-9-]+(\\.com)?\\.kz$", var.domain))
    error_message = "The domain must look like example.kz."
  }
}
variable "github_repository" {
  type        = string
  default     = "Eljonio/bolisu"
  description = "The only repository whose workflows may deploy"
}
variable "expose_operations" {
  type        = bool
  default     = true
  description = "Publish the dashboards and the cluster API that CI needs. Off while the cluster is a laptop"
}
