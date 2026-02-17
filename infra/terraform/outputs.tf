output "network_id" {
  description = "VPC/VNet identifier."
  value       = module.network.network_id
}

output "database_subnet_id" {
  description = "Database subnet identifier."
  value       = module.network.database_subnet_id
}

output "gateway_subnet_id" {
  description = "Gateway subnet identifier."
  value       = module.network.gateway_subnet_id
}

output "security_group_id" {
  description = "Primary database security group/NSG placeholder identifier."
  value       = module.network.security_group_id
}
