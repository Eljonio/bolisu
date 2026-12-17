output "name_servers" {
  description = "Enter these at the domain registrar"
  value       = cloudflare_zone.main.name_servers
}
