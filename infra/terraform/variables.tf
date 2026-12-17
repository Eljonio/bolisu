variable "project_id" {
  type        = string
  description = "Google Cloud project"
}
variable "region" {
  type    = string
  default = "europe-west3"
}
variable "zone" {
  type        = string
  default     = "europe-west3-a"
  description = "One zone keeps the cluster fee and cross-zone traffic down"
}
variable "domain" {
  type        = string
  default     = ""
  description = "Registered .kz domain. Empty skips DNS until it is bought."
}
variable "github_repository" {
  type    = string
  default = "Eljonio/bolisu"
}
variable "machine_type" {
  type    = string
  default = "e2-standard-2"
}
variable "max_nodes" {
  type    = number
  default = 4
}
variable "acme_email" {
  type        = string
  default     = ""
  description = "Contact for certificate expiry notices. Empty skips the certificate issuer."
}
variable "billing_account" {
  type        = string
  default     = ""
  description = "Set to create a budget alert"
}
variable "monthly_budget_usd" {
  type    = number
  default = 100
}
