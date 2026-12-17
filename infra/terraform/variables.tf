variable "domain" {
  type        = string
  description = "Registered .kz domain"
}
variable "cloudflare_account_id" {
  type = string
}
variable "github_repository" {
  type    = string
  default = "Eljonio/bolisu"
}
