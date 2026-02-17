# NimbusDB Platform Foundation

NimbusDB is a production-oriented **Database-as-a-Service (DBaaS)** foundation designed around intent-first workflows, safe defaults, and explainable behavior.

This repository is a local runnable monorepo with:
- React control plane UI (`apps/web`)
- Fastify REST API (`apps/api`)
- Shared domain contracts and Zod schemas (`packages/shared`)
- Security/network architecture docs (`docs`)
- Terraform infrastructure stubs (`infra/terraform`)

---

## 1) Monorepo Layout

```text
.
├── apps
│   ├── api          # Fastify API, simulation engine, JSON persistence
│   └── web          # Vite + React UI, React Query, Router, Tailwind
├── packages
│   └── shared       # Domain models, Zod schemas, derived-state logic
├── docs
│   └── NETWORK_SECURITY.md
└── infra
    └── terraform    # Network, subnet, SG/NSG, gateway/logging placeholders
```

---

## 2) Requirements

- Node.js `>= 20`
- npm `>= 10`

Works locally on macOS and Linux.

---

## 3) Install

```bash
npm install
```

---

## 4) Run

Run API and web together:

```bash
npm run dev
```

Default ports:
- Web UI: `http://localhost:5173`
- API: `http://localhost:4000`

You can also run each app independently:

```bash
npm run dev --workspace @nimbusdb/api
npm run dev --workspace @nimbusdb/web
```

---

## 5) Quality Commands

```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

---

## 6) Architecture Overview

### Shared Domain Contracts (`@nimbusdb/shared`)
- Core entities: `Org`, `Project`, `Cluster`, `Operation`, `AuditLog`
- Strict enums for plan tiers, environments, engine/provider/intent/access/status
- Request/response schemas for API payloads
- `deriveClusterState(cluster)` computes:
  - primary region / multi-region posture
  - write/read behavior
  - quorum model
  - RPO/RTO hints
  - warnings

### API (`apps/api`)
- Fastify REST API with Zod request/response validation
- Backed by in-memory state + persisted JSON file (`apps/api/data/store.json`)
- Provisioning simulation:
  - stepwise progression
  - configurable failure probability (`NIMBUS_SIM_FAILURE_RATE`)
- Operation lifecycle simulation:
  - `PENDING -> RUNNING -> SUCCEEDED/FAILED`
  - cluster side-effects and audit events
- OpenAPI contract maintained at: `apps/api/openapi.yaml`

### Web (`apps/web`)
- Intent-first UX with project-scoped workflows
- React Query for all server state
- React Router for:
  - `/clusters`
  - `/clusters/new`
  - `/clusters/:id/provisioning`
  - `/clusters/:id`
- UI built with Tailwind + shadcn-style primitives using Radix
- Includes:
  - Org/project switcher + create project modal
  - Cluster list with search/filter
  - 6-step cluster builder wizard
  - Provisioning timeline with technical detail toggle
  - Full cluster dashboard tabs (overview, performance, topology, operations, security, backups, settings)

---

## 7) API Endpoints

- `GET /orgs`
- `GET /orgs/:orgId/projects`
- `POST /projects`
- `GET /projects/:projectId/clusters`
- `POST /projects/:projectId/clusters`
- `GET /clusters/:clusterId`
- `PATCH /clusters/:clusterId`
- `GET /clusters/:clusterId/provisioning`
- `POST /clusters/:clusterId/operations`
- `GET /clusters/:clusterId/operations`
- `GET /audit-logs`

---

## 8) Security & Network Documentation

See `docs/NETWORK_SECURITY.md` for:
- control-plane vs data-plane boundary
- tenant isolation model
- private connectivity strategy (PrivateLink / Private Link / PSC)
- subnet/routing/egress design
- DNS split-horizon
- defense-in-depth posture
- threat model (credential theft, lateral movement, misconfiguration, insider risk)

---

## 9) Infrastructure Stubs

`infra/terraform` includes:
- top-level wiring module
- `modules/network` placeholders for VPC/VNet, subnets, SG/NSG, gateway tier, flow logs
- documented variables and outputs

These are intentionally provider-agnostic placeholders for future cloud-specific modules.

---

## 10) Where Real Provisioning Hooks In

Real cloud provisioning should replace current simulation points in:
- `apps/api/src/simulator.ts` (lifecycle state transitions)
- `apps/api/src/app.ts` cluster/operation mutation handlers
- `infra/terraform/modules/*` placeholder resources

The current code intentionally keeps these seams explicit so control-plane API and UX can evolve without locking into one provider implementation too early.