variable "network_name" {
  type        = string
  description = "Logical network name."
}

variable "region" {
  type        = string
  description = "Cloud region for network resources."
}

variable "cidr_block" {
  type        = string
  description = "Top-level network CIDR."
}

variable "management_subnet_cidr" {
  type        = string
  description = "Management subnet CIDR."
}

variable "database_subnet_cidr" {
  type        = string
  description = "Database subnet CIDR."
}

variable "egress_subnet_cidr" {
  type        = string
  description = "Egress subnet CIDR."
}

variable "gateway_subnet_cidr" {
  type        = string
  description = "Gateway subnet CIDR."
}

variable "enable_gateway_tier" {
  type        = bool
  description = "Whether to provision gateway tier placeholders."
}

variable "enable_flow_logs" {
  type        = bool
  description = "Whether to provision flow log placeholders."
}

variable "tags" {
  type        = map(string)
  description = "Tags applied to resources."
  default     = {}
}
