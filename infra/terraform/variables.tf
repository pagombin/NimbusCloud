variable "project_name" {
  type        = string
  description = "NimbusDB project identifier."
  default     = "nimbusdb"
}

variable "environment" {
  type        = string
  description = "Deployment environment (dev/staging/prod)."
  default     = "dev"
}

variable "region" {
  type        = string
  description = "Primary cloud region."
  default     = "us-east-1"
}

variable "vpc_cidr" {
  type        = string
  description = "CIDR block for control/data plane network boundary."
  default     = "10.40.0.0/16"
}

variable "management_subnet_cidr" {
  type        = string
  description = "CIDR for management/control agents."
  default     = "10.40.0.0/20"
}

variable "database_subnet_cidr" {
  type        = string
  description = "CIDR for database nodes."
  default     = "10.40.16.0/20"
}

variable "egress_subnet_cidr" {
  type        = string
  description = "CIDR for controlled egress tier."
  default     = "10.40.32.0/20"
}

variable "gateway_subnet_cidr" {
  type        = string
  description = "CIDR for optional gateway tier."
  default     = "10.40.48.0/20"
}

variable "enable_gateway_tier" {
  type        = bool
  description = "Create placeholder gateway tier resources."
  default     = true
}

variable "enable_flow_logs" {
  type        = bool
  description = "Enable network flow log placeholders."
  default     = true
}

variable "extra_tags" {
  type        = map(string)
  description = "Additional tags merged into all resources."
  default     = {}
}
