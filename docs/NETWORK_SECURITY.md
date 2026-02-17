# NimbusDB Network & Security Architecture

NimbusDB follows a **control-plane / data-plane split** and a **cell-based tenant isolation model** to reduce blast radius, simplify operations, and preserve predictable security guarantees.

## 1) Control Plane vs Data Plane

### Control Plane
- Hosts API, orchestration, policy evaluation, audit services, and provisioning workflows.
- Multi-tenant by design, but logically isolated via:
  - strict tenant-scoped authorization,
  - immutable audit trails,
  - policy-as-code checks before every mutating operation.
- Never serves tenant database traffic directly.

### Data Plane
- Runs tenant database engine nodes and per-tenant networking controls.
- Designed around isolated cells (project/cluster scoped) with independent failure boundaries.
- Exposes data access through private connectivity primitives by default.

**Security principle:** compromise of control-plane service identity must not grant broad data-plane network reach without additional policy and identity checks.

## 2) Tenant Isolation Model (Cell-Based)

- A **cell** is an isolated deployment slice containing:
  - database nodes,
  - subnet allocations,
  - security boundary objects (SG/NSG),
  - telemetry endpoints.
- Cells are scoped to org/project/cluster context.
- No east-west traffic between cells unless explicitly required by managed services and then only via deny-by-default policies.

Isolation controls:
- network-level isolation (subnets + SG/NSG),
- identity isolation (workload identity per cell),
- data isolation (encryption keys and credentials scoped per cluster),
- operational isolation (maintenance and failover actions scoped to cell).

## 3) Private Connectivity First

NimbusDB defaults to private access and supports cloud-native private paths:
- AWS PrivateLink
- Azure Private Link
- GCP Private Service Connect (PSC)

Public endpoints are optional and guarded:
- explicit opt-in,
- allowlist constraints,
- high-friction acknowledgement for `0.0.0.0/0`.

## 4) Gateway Tier Concept

A future gateway tier provides:
- protocol-aware ingress normalization,
- rate limiting and threat detection,
- mutual TLS termination where required,
- tenant-scoped policy enforcement before data-plane handoff.

Current foundation models this layer as an explicit Terraform placeholder to avoid coupling application logic to eventual network edge implementation details.

## 5) Subnet Design

Per region, each cell allocates:
- **management subnet** (automation/control agents),
- **database subnet** (engine nodes),
- **egress subnet** (controlled outbound path),
- optional **gateway subnet** (future managed gateway tier).

Design constraints:
- no direct internet route from database subnet,
- NAT/egress only through controlled egress tier,
- least-privilege SG/NSG rules by role.

## 6) Routing Rules

High-level routing model:
- control plane -> management interfaces through authenticated service paths only,
- application clients -> private endpoints -> gateway (optional) -> database nodes,
- replication traffic constrained to explicitly approved intra-cluster paths.

Route table controls ensure:
- no transitive trust between tenant cells,
- deterministic primary/secondary region failover routes,
- no ad-hoc peering in production cells.

## 7) Egress Controls

Egress is allowlist-based:
- package/image sources,
- telemetry sinks,
- key management and identity endpoints.

All other outbound traffic is denied by default. Egress logs are retained for anomaly detection and incident response.

## 8) DNS Split-Horizon

NimbusDB uses split-horizon DNS:
- private zones for tenant runtime resolution (inside VPC/VNet),
- controlled public records only for explicitly public guarded endpoints.

This prevents accidental resolution leakage and supports private-only service discovery.

## 9) Defense in Depth

Defense stack includes:
- network segmentation (subnets + SG/NSG),
- workload identity and short-lived credentials,
- TLS in transit and encryption at rest,
- policy guardrails in UI + API validation,
- immutable audit logs for sensitive actions,
- anomaly detection from logs/metrics/traces.

No single layer is assumed sufficient.

## 10) Multi-Region Design

NimbusDB is **single-cloud, multi-region first**:
- region 1 primary write path,
- region N secondaries/standbys for HA/DR/read locality,
- intent-driven topology defaults balancing latency and resilience.

Operational posture:
- periodic failover simulation,
- replication lag SLOs,
- region-level blast radius containment.

## 11) Future Multi-Cloud Strategy

Multi-cloud support is staged:
1. normalize policy and topology contracts in control plane,
2. abstract provider-specific private connectivity with capability flags,
3. enforce consistent security posture despite provider differences.

Design avoids provider lock-in by keeping platform intent and guardrails independent from infra module internals.

## 12) Explicit Threat Model

### Credential Theft
Risk:
- leaked admin credentials or workload secrets.

Mitigations:
- short-lived credentials and rotation workflows,
- scoped IAM/service identities,
- mandatory audit for credential operations.

### Lateral Movement
Risk:
- attacker pivots from one cluster/cell into another.

Mitigations:
- deny-by-default east-west traffic,
- per-cell identity and SG/NSG segmentation,
- no shared broad network trust domain.

### Misconfiguration
Risk:
- unsafe public exposure, overly broad CIDRs, weakened failover posture.

Mitigations:
- safe defaults (private-only),
- typed confirmation for dangerous configurations,
- intent-first UI with explicit consequences and warnings.

### Insider Risk
Risk:
- privileged actor performs destructive or policy-violating actions.

Mitigations:
- strict project scoping,
- immutable audit logs,
- high-friction confirmations for destructive operations,
- future RBAC/approval gates for critical changes.

---

This document defines the security baseline for NimbusDB platform foundation. Future iterations should map these controls to concrete cloud resources, policy engines, and runtime enforcement telemetry.
