output "network_id" {
  description = "Placeholder VPC/VNet resource id."
  value       = terraform_data.network.id
}

output "management_subnet_id" {
  description = "Management subnet placeholder id."
  value       = terraform_data.management_subnet.id
}

output "database_subnet_id" {
  description = "Database subnet placeholder id."
  value       = terraform_data.database_subnet.id
}

output "egress_subnet_id" {
  description = "Egress subnet placeholder id."
  value       = terraform_data.egress_subnet.id
}

output "gateway_subnet_id" {
  description = "Gateway subnet placeholder id, if enabled."
  value       = try(terraform_data.gateway_subnet[0].id, null)
}

output "security_group_id" {
  description = "Security group/NSG placeholder id."
  value       = terraform_data.security_group.id
}

output "flow_logs_id" {
  description = "Network flow log placeholder id, if enabled."
  value       = try(terraform_data.network_flow_logs[0].id, null)
}
