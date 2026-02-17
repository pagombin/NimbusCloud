terraform {
  required_version = ">= 1.6.0"
}

locals {
  common_tags = merge(
    {
      "project"     = var.project_name
      "environment" = var.environment
      "managed_by"  = "terraform"
    },
    var.extra_tags
  )
}

module "network" {
  source = "./modules/network"

  network_name           = "${var.project_name}-${var.environment}"
  region                 = var.region
  cidr_block             = var.vpc_cidr
  management_subnet_cidr = var.management_subnet_cidr
  database_subnet_cidr   = var.database_subnet_cidr
  egress_subnet_cidr     = var.egress_subnet_cidr
  gateway_subnet_cidr    = var.gateway_subnet_cidr
  enable_gateway_tier    = var.enable_gateway_tier
  enable_flow_logs       = var.enable_flow_logs
  tags                   = local.common_tags
}
