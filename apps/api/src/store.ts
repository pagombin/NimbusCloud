import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import {
  AuditLogSchema,
  ClusterProvisioningStateSchema,
  ClusterSchema,
  OperationSchema,
  ProjectSchema,
  ProvisioningStepCatalog,
  type AuditLog,
  type Cluster,
  type ClusterProvisioningState,
  type Operation,
  type Org,
  type Project
} from "@nimbusdb/shared";
import { z } from "zod";

const StoreDataSchema = z.object({
  orgs: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(2),
      planTier: z.enum(["free", "team", "enterprise"]),
      createdAt: z.string().datetime({ offset: true })
    })
  ),
  projects: z.array(ProjectSchema),
  clusters: z.array(ClusterSchema),
  operations: z.array(OperationSchema),
  auditLogs: z.array(AuditLogSchema),
  provisioningStates: z.record(z.string(), ClusterProvisioningStateSchema)
});

export type StoreData = z.infer<typeof StoreDataSchema>;

export interface AppendAuditLogInput {
  orgId: string;
  projectId: string;
  clusterId?: string;
  actor: string;
  action: string;
  metadata?: Record<string, string>;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function createInitialProvisioningState(clusterId: string): ClusterProvisioningState {
  const now = nowIso();
  const steps = ProvisioningStepCatalog.map((step, index) => ({
    id: step.id,
    label: step.label,
    status: index === 0 ? "RUNNING" : "PENDING",
    startedAt: index === 0 ? now : undefined,
    completedAt: undefined,
    friendlyExplanation: step.friendlyExplanation,
    technicalDetails: [...step.technicalDetails],
    errorMessage: undefined
  }));

  return ClusterProvisioningStateSchema.parse({
    clusterId,
    clusterStatus: "PROVISIONING",
    steps,
    updatedAt: now
  });
}

export function createSeedStoreData(): StoreData {
  const createdAt = nowIso();
  const updatedAt = createdAt;

  const orgs: Org[] = [
    {
      id: "org_acme",
      name: "Acme Labs",
      planTier: "enterprise",
      createdAt
    },
    {
      id: "org_northwind",
      name: "Northwind Collective",
      planTier: "team",
      createdAt
    }
  ];

  const projects: Project[] = [
    {
      id: "proj_checkout_prod",
      orgId: "org_acme",
      name: "Checkout Platform",
      environment: "prod",
      createdAt
    },
    {
      id: "proj_checkout_staging",
      orgId: "org_acme",
      name: "Checkout Staging",
      environment: "staging",
      createdAt
    },
    {
      id: "proj_billing_dev",
      orgId: "org_northwind",
      name: "Billing Sandbox",
      environment: "dev",
      createdAt
    }
  ];

  const clusters: Cluster[] = [
    {
      id: "clu_orders_ready",
      projectId: "proj_checkout_prod",
      name: "orders-ha",
      engine: "postgres",
      provider: "aws",
      regions: ["us-east-1", "us-west-2"],
      sizeTier: "medium",
      intent: "high_availability",
      accessMode: "private_only",
      ipAllowlist: [],
      status: "READY",
      maintenanceWindow: "Sun 02:00-03:00 UTC",
      tlsEnforced: true,
      createdAt,
      updatedAt
    },
    {
      id: "clu_catalog_build",
      projectId: "proj_checkout_staging",
      name: "catalog-fastwrites",
      engine: "mongodb",
      provider: "aws",
      regions: ["us-east-1"],
      sizeTier: "small",
      intent: "fastest_writes",
      accessMode: "private_only",
      ipAllowlist: [],
      status: "PROVISIONING",
      maintenanceWindow: "Sat 01:00-02:00 UTC",
      tlsEnforced: true,
      createdAt,
      updatedAt
    }
  ];

  const operations: Operation[] = [
    {
      id: "op_seed_1",
      clusterId: "clu_orders_ready",
      type: "rotate_credentials",
      requestedBy: "sre@nimbusdb.local",
      requestedAt: createdAt,
      status: "SUCCEEDED",
      impactSummary: "Rotates database service credentials without application downtime.",
      auditTrail: [
        {
          timestamp: createdAt,
          actor: "system",
          message: "Operation completed during seed initialization."
        }
      ]
    }
  ];

  const auditLogs: AuditLog[] = [
    {
      id: "audit_seed_1",
      orgId: "org_acme",
      projectId: "proj_checkout_prod",
      clusterId: "clu_orders_ready",
      actor: "platform-bootstrap",
      action: "cluster.seeded",
      timestamp: createdAt,
      metadata: {
        source: "seed",
        note: "Initial cluster created for demo realism."
      }
    }
  ];

  const provisioningStates: Record<string, ClusterProvisioningState> = {
    clu_catalog_build: createInitialProvisioningState("clu_catalog_build")
  };

  return StoreDataSchema.parse({
    orgs,
    projects,
    clusters,
    operations,
    auditLogs,
    provisioningStates
  });
}

export class DataStore {
  public data: StoreData;
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.data = createSeedStoreData();
  }

  async load(): Promise<void> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      this.data = StoreDataSchema.parse(JSON.parse(raw));
      return;
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code !== "ENOENT") {
        throw error;
      }
    }

    this.data = createSeedStoreData();
    await this.save();
  }

  async save(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(this.data, null, 2), "utf8");
  }

  async appendAuditLog(input: AppendAuditLogInput): Promise<void> {
    this.data.auditLogs.unshift(
      AuditLogSchema.parse({
        id: `audit_${randomUUID()}`,
        orgId: input.orgId,
        projectId: input.projectId,
        clusterId: input.clusterId,
        actor: input.actor,
        action: input.action,
        timestamp: nowIso(),
        metadata: input.metadata ?? {}
      })
    );

    await this.save();
  }
}

export function currentIsoTimestamp(): string {
  return nowIso();
}
