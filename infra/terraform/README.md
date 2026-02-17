# NimbusDB Terraform Stubs

This directory contains infrastructure placeholders for NimbusDB network foundations.

## Modules

- `modules/network`
  - VPC/VNet placeholder
  - Management, database, egress, and gateway subnets
  - Security group / NSG policy placeholder
  - Gateway tier placeholder
  - Flow log / logging placeholder

## Why placeholders?

NimbusDB currently focuses on control-plane and UX validation. These Terraform resources intentionally model interfaces and boundaries without tying implementation to one cloud provider too early.

The module contract can later be mapped to:
- AWS: VPC, subnets, SG, VPC endpoints, flow logs
- Azure: VNet, subnets, NSG, private endpoints, NSG flow logs
- GCP: VPC, subnetworks, firewall rules, PSC endpoints, VPC flow logs

## Usage

```bash
cd infra/terraform
terraform init
terraform plan
```

Provider configuration and real resources are expected in future iterations.
