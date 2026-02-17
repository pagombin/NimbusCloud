terraform {
  required_version = ">= 1.6.0"
}

locals {
  gateway_enabled = var.enable_gateway_tier ? "enabled" : "disabled"
  flow_logs_state = var.enable_flow_logs ? "enabled" : "disabled"
}

# Placeholder resource representing the provider-specific VPC/VNet object.
resource "terraform_data" "network" {
  input = {
    name       = var.network_name
    region     = var.region
    cidr_block = var.cidr_block
    tags       = var.tags
  }
}

resource "terraform_data" "management_subnet" {
  input = {
    network_id = terraform_data.network.id
    cidr       = var.management_subnet_cidr
    role       = "management"
  }
}

resource "terraform_data" "database_subnet" {
  input = {
    network_id = terraform_data.network.id
    cidr       = var.database_subnet_cidr
    role       = "database"
  }
}

resource "terraform_data" "egress_subnet" {
  input = {
    network_id = terraform_data.network.id
    cidr       = var.egress_subnet_cidr
    role       = "egress"
  }
}

resource "terraform_data" "gateway_subnet" {
  count = var.enable_gateway_tier ? 1 : 0
  input = {
    network_id = terraform_data.network.id
    cidr       = var.gateway_subnet_cidr
    role       = "gateway"
  }
}

# Placeholder for SG/NSG rules. Actual rule definitions are cloud-provider specific.
resource "terraform_data" "security_group" {
  input = {
    network_id = terraform_data.network.id
    policy = {
      ingress = "deny-by-default; explicit allowlist only"
      egress  = "restricted to approved control dependencies"
    }
  }
}

# Placeholder for gateway tier: private endpoint routing / L7 policy attachment.
resource "terraform_data" "gateway_tier" {
  count = var.enable_gateway_tier ? 1 : 0
  input = {
    status = local.gateway_enabled
    notes  = "Attach provider-native private connectivity adapters in implementation phase."
  }
}

# Placeholder for flow log sink and retention policy wiring.
resource "terraform_data" "network_flow_logs" {
  count = var.enable_flow_logs ? 1 : 0
  input = {
    status     = local.flow_logs_state
    retention  = "90d"
    destination = "central-security-lake"
  }
}
