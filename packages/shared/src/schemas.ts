import { z } from "zod";

export const REGION_CODE_REGEX = /^[a-z]{2,}-[a-z]+-\d$/;
export const IPV4_CIDR_REGEX =
  /^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)\/([0-9]|[1-2][0-9]|3[0-2])$/;

export const UNSAFE_ALLOWLIST_CONFIRMATION = "I UNDERSTAND THE RISK";

export const PlanTierSchema = z.enum(["free", "team", "enterprise"]);
export const EnvironmentSchema = z.enum(["dev", "staging", "prod"]);
export const EngineSchema = z.enum(["mongodb", "postgres", "mysql"]);
export const ProviderSchema = z.enum(["aws", "azure", "gcp"]);
export const SizeTierSchema = z.enum(["small", "medium", "large"]);
export const IntentSchema = z.enum([
  "fastest_writes",
  "high_availability",
  "disaster_recovery",
  "global_reads",
  "lowest_cost"
]);
export const AccessModeSchema = z.enum(["private_only", "public_guarded"]);
export const ClusterStatusSchema = z.enum([
  "DRAFT",
  "PROVISIONING",
  "READY",
  "DEGRADED",
  "ERROR",
  "DELETING"
]);
export const OperationStatusSchema = z.enum([
  "PENDING",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
  "CANCELLED"
]);
export const OperationTypeSchema = z.enum([
  "rolling_restart",
  "stepdown_primary",
  "resize_cluster",
  "add_region",
  "add_read_replica",
  "simulate_failover",
  "rotate_credentials",
  "update_ip_allowlist",
  "restore_backup",
  "delete_cluster"
]);
export const ProvisioningStepStatusSchema = z.enum(["PENDING", "RUNNING", "SUCCEEDED", "FAILED"]);
export const ProvisioningStepIdSchema = z.enum([
  "validation",
  "capacity_reservation",
  "infra_provisioning",
  "db_bootstrap",
  "replication_setup",
  "backups_monitoring",
  "health_checks"
]);

export const IsoDateTimeSchema = z.string().datetime({ offset: true });
export const RegionCodeSchema = z.string().regex(REGION_CODE_REGEX);
export const CidrSchema = z.string().regex(IPV4_CIDR_REGEX);

export const OrgSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).max(80),
  planTier: PlanTierSchema,
  createdAt: IsoDateTimeSchema
});

export const ProjectSchema = z.object({
  id: z.string().min(1),
  orgId: z.string().min(1),
  name: z.string().min(2).max(80),
  environment: EnvironmentSchema,
  createdAt: IsoDateTimeSchema
});

export const ClusterSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  name: z.string().min(3).max(80),
  engine: EngineSchema,
  provider: ProviderSchema,
  regions: z.array(RegionCodeSchema).min(1).max(5),
  sizeTier: SizeTierSchema,
  intent: IntentSchema,
  accessMode: AccessModeSchema,
  ipAllowlist: z.array(CidrSchema).default([]),
  status: ClusterStatusSchema,
  maintenanceWindow: z.string().min(3).max(80).default("Sun 02:00-03:00 UTC"),
  tlsEnforced: z.boolean().default(true),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema
});

export const ClusterDerivedStateSchema = z.object({
  primaryRegion: RegionCodeSchema,
  isMultiRegion: z.boolean(),
  writeBehavior: z.string().min(3),
  readBehavior: z.string().min(3),
  quorumModel: z.string().min(3),
  rpo: z.string().min(2),
  rto: z.string().min(2),
  latencyHint: z.string().min(3),
  warnings: z.array(z.string())
});

export const OperationAuditEntrySchema = z.object({
  timestamp: IsoDateTimeSchema,
  actor: z.string().min(1),
  message: z.string().min(3)
});

export const OperationSchema = z.object({
  id: z.string().min(1),
  clusterId: z.string().min(1),
  type: OperationTypeSchema,
  requestedBy: z.string().min(1),
  requestedAt: IsoDateTimeSchema,
  status: OperationStatusSchema,
  impactSummary: z.string().min(3),
  auditTrail: z.array(OperationAuditEntrySchema)
});

export const AuditLogSchema = z.object({
  id: z.string().min(1),
  orgId: z.string().min(1),
  projectId: z.string().min(1),
  clusterId: z.string().min(1).optional(),
  actor: z.string().min(1),
  action: z.string().min(2),
  timestamp: IsoDateTimeSchema,
  metadata: z.record(z.string(), z.string()).default({})
});

const ClusterConfigInputSchema = z.object({
  name: z.string().min(3).max(80),
  engine: EngineSchema,
  provider: ProviderSchema,
  regions: z.array(RegionCodeSchema).min(1).max(5),
  sizeTier: SizeTierSchema,
  intent: IntentSchema,
  accessMode: AccessModeSchema.default("private_only"),
  ipAllowlist: z.array(CidrSchema).default([]),
  tlsEnforced: z.boolean().default(true)
});

const BroadAllowlistGuardSchema = z.object({
  dangerouslyAllowAnyIpv4: z.boolean().optional(),
  confirmationText: z.string().optional()
});

export const CreateProjectInputSchema = z.object({
  orgId: z.string().min(1),
  name: z.string().min(2).max(80),
  environment: EnvironmentSchema
});

export const CreateClusterInputSchema = ClusterConfigInputSchema.extend(
  BroadAllowlistGuardSchema.shape
).superRefine((input, ctx) => {
  const hasWideOpenAllowlist = input.ipAllowlist.includes("0.0.0.0/0");
  if (!hasWideOpenAllowlist) {
    return;
  }

  if (input.accessMode !== "public_guarded") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["accessMode"],
      message: "0.0.0.0/0 can only be used when access mode is public_guarded."
    });
  }

  if (input.dangerouslyAllowAnyIpv4 !== true) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["dangerouslyAllowAnyIpv4"],
      message: "Explicit acknowledgement required when using 0.0.0.0/0."
    });
  }

  if (input.confirmationText !== UNSAFE_ALLOWLIST_CONFIRMATION) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["confirmationText"],
      message: `Type "${UNSAFE_ALLOWLIST_CONFIRMATION}" to continue.`
    });
  }
});

export const UpdateClusterInputSchema = z
  .object({
    name: z.string().min(3).max(80).optional(),
    sizeTier: SizeTierSchema.optional(),
    accessMode: AccessModeSchema.optional(),
    ipAllowlist: z.array(CidrSchema).optional(),
    maintenanceWindow: z.string().min(3).max(80).optional(),
    dangerouslyAllowAnyIpv4: z.boolean().optional(),
    confirmationText: z.string().optional()
  })
  .superRefine((input, ctx) => {
    const allowlist = input.ipAllowlist ?? [];
    const hasWideOpenAllowlist = allowlist.includes("0.0.0.0/0");
    if (!hasWideOpenAllowlist) {
      return;
    }

    if (input.accessMode && input.accessMode !== "public_guarded") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["accessMode"],
        message: "0.0.0.0/0 requires public_guarded access mode."
      });
    }

    if (input.dangerouslyAllowAnyIpv4 !== true) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dangerouslyAllowAnyIpv4"],
        message: "Explicit acknowledgement required when using 0.0.0.0/0."
      });
    }

    if (input.confirmationText !== UNSAFE_ALLOWLIST_CONFIRMATION) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["confirmationText"],
        message: `Type "${UNSAFE_ALLOWLIST_CONFIRMATION}" to continue.`
      });
    }
  });

export const CreateOperationInputSchema = z.object({
  type: OperationTypeSchema,
  requestedBy: z.string().min(2),
  impactSummary: z.string().min(3).max(400).optional()
});

export const ProvisioningStepSchema = z.object({
  id: ProvisioningStepIdSchema,
  label: z.string().min(3),
  status: ProvisioningStepStatusSchema,
  startedAt: IsoDateTimeSchema.optional(),
  completedAt: IsoDateTimeSchema.optional(),
  friendlyExplanation: z.string().min(8),
  technicalDetails: z.array(z.string()),
  errorMessage: z.string().optional()
});

export const ClusterProvisioningStateSchema = z.object({
  clusterId: z.string().min(1),
  clusterStatus: ClusterStatusSchema,
  steps: z.array(ProvisioningStepSchema),
  updatedAt: IsoDateTimeSchema
});

export const ListOrgsResponseSchema = z.object({
  orgs: z.array(OrgSchema)
});

export const ListProjectsResponseSchema = z.object({
  projects: z.array(ProjectSchema)
});

export const ProjectResponseSchema = z.object({
  project: ProjectSchema
});

export const ListClustersResponseSchema = z.object({
  clusters: z.array(ClusterSchema)
});

export const ClusterWithDerivedStateSchema = z.object({
  cluster: ClusterSchema,
  derivedState: ClusterDerivedStateSchema
});

export const ListOperationsResponseSchema = z.object({
  operations: z.array(OperationSchema)
});

export const OperationResponseSchema = z.object({
  operation: OperationSchema
});

export const ListAuditLogsResponseSchema = z.object({
  auditLogs: z.array(AuditLogSchema)
});

export const ProvisioningStepCatalog = [
  {
    id: "validation",
    label: "Validation",
    friendlyExplanation:
      "NimbusDB validates configuration, quota, and policy checks before touching infrastructure.",
    technicalDetails: [
      "Schema validation against engine/provider constraints",
      "Policy checks for network and security defaults",
      "Capacity and quota pre-flight checks"
    ]
  },
  {
    id: "capacity_reservation",
    label: "Capacity reservation",
    friendlyExplanation:
      "Reserved compute and storage capacity is held to reduce failed mid-flight provisioning.",
    technicalDetails: [
      "Node class reservation in target region(s)",
      "Storage class and IOPS entitlement verification",
      "Cell placement and anti-affinity checks"
    ]
  },
  {
    id: "infra_provisioning",
    label: "Infrastructure provisioning",
    friendlyExplanation:
      "Network paths, security boundaries, and host resources are provisioned for the cluster cell.",
    technicalDetails: [
      "Subnet and security policy attachment",
      "Private connectivity endpoint wiring",
      "Observability and logging bootstrap"
    ]
  },
  {
    id: "db_bootstrap",
    label: "DB bootstrap",
    friendlyExplanation:
      "The selected database engine is initialized with hardened defaults and baseline users.",
    technicalDetails: [
      "Engine image start and config render",
      "TLS and credential bootstrap",
      "Initial parameter template application"
    ]
  },
  {
    id: "replication_setup",
    label: "Replication setup",
    friendlyExplanation:
      "Replication topology is configured based on your intent to balance write safety and latency.",
    technicalDetails: [
      "Primary/replica role assignment",
      "Quorum or sync mode alignment with intent",
      "Cross-region replication channel validation"
    ]
  },
  {
    id: "backups_monitoring",
    label: "Backups + monitoring",
    friendlyExplanation:
      "Backup schedules and telemetry pipelines are enabled before the cluster is marked healthy.",
    technicalDetails: [
      "Snapshot policy activation",
      "PITR stream initialization",
      "Metrics, logs, and alerts registration"
    ]
  },
  {
    id: "health_checks",
    label: "Health checks",
    friendlyExplanation:
      "Read/write checks, failover checks, and control-plane reconciliations finalize provisioning.",
    technicalDetails: [
      "Synthetic transaction and latency probes",
      "Replication lag and backup state checks",
      "Control-plane readiness reconciliation"
    ]
  }
] as const;

export function deriveClusterState(cluster: Cluster): ClusterDerivedState {
  const primaryRegion = cluster.regions[0];
  const isMultiRegion = cluster.regions.length > 1;
  const warnings: string[] = [];

  let writeBehavior = "";
  let readBehavior = "";
  let quorumModel = "";

  if (cluster.engine === "mongodb") {
    writeBehavior =
      "Writes are accepted by the primary and acknowledged based on write concern; majority is recommended for durability.";
    readBehavior = isMultiRegion
      ? "Reads can be served from secondaries for lower latency, with consistency tradeoffs."
      : "Reads are primarily served from the primary to avoid stale reads.";
    quorumModel = isMultiRegion
      ? "Majority quorum across replica set members distributed across regions."
      : "Replica set quorum within a single region; failover scope is regional.";
  } else if (cluster.engine === "postgres") {
    writeBehavior =
      "Writes always land on a single primary and replicate via WAL shipping to standby nodes.";
    readBehavior = isMultiRegion
      ? "Read traffic can be offloaded to regional read replicas with eventual consistency."
      : "Reads and writes are concentrated in the primary region unless local replicas are added.";
    quorumModel =
      "Single-writer topology with synchronous/async standby behavior determined by intent and latency budget.";
  } else {
    writeBehavior =
      "Writes commit on the primary and propagate through binlog replication to followers.";
    readBehavior = isMultiRegion
      ? "Global read replicas provide low-latency reads while writes stay primary-bound."
      : "Reads are served from primary unless explicit replicas are configured.";
    quorumModel =
      "Primary plus replica topology; semi-sync or async replication chosen based on durability intent.";
  }

  let rpo = "up to 15 minutes";
  let rto = "30+ minutes";
  let latencyHint = "Best for cost-sensitive workloads that tolerate recovery lag.";

  switch (cluster.intent) {
    case "fastest_writes":
      rpo = isMultiRegion ? "< 5 minutes for cross-region data" : "< 1 minute";
      rto = "5-15 minutes";
      latencyHint =
        "Write latency is optimized around the primary region; cross-region acknowledgements are minimized.";
      break;
    case "high_availability":
      rpo = "< 1 minute";
      rto = "< 5 minutes";
      latencyHint =
        "Balanced profile with stronger durability acknowledgements and fast failover readiness.";
      break;
    case "disaster_recovery":
      rpo = "near-zero for committed writes";
      rto = "< 15 minutes";
      latencyHint =
        "Prioritizes survivability across region failures; write latency may increase for stronger safety.";
      break;
    case "global_reads":
      rpo = "< 1 minute";
      rto = "5-10 minutes";
      latencyHint =
        "Optimizes global read latency with regional replicas while writes still route through primary.";
      break;
    case "lowest_cost":
      rpo = "up to 15 minutes";
      rto = "30+ minutes";
      latencyHint = "Lower overhead profile tuned for development and non-critical services.";
      break;
  }

  if (!isMultiRegion && cluster.intent !== "lowest_cost") {
    warnings.push(
      "Single-region topology limits resilience. Consider adding a secondary region for failover."
    );
  }

  if (cluster.accessMode === "public_guarded") {
    warnings.push(
      "Public endpoint enabled with guardrails. Keep allowlists narrow and monitor access continuously."
    );
  }

  if (cluster.sizeTier === "small" && cluster.intent === "high_availability") {
    warnings.push(
      "Small tier may constrain failover headroom during regional disruption or maintenance."
    );
  }

  if (cluster.engine === "postgres" && cluster.intent === "global_reads") {
    warnings.push(
      "Postgres remains single-writer; multi-region writes are not active-active in this topology."
    );
  }

  return ClusterDerivedStateSchema.parse({
    primaryRegion,
    isMultiRegion,
    writeBehavior,
    readBehavior,
    quorumModel,
    rpo,
    rto,
    latencyHint,
    warnings
  });
}

export type Org = z.infer<typeof OrgSchema>;
export type Project = z.infer<typeof ProjectSchema>;
export type Cluster = z.infer<typeof ClusterSchema>;
export type ClusterDerivedState = z.infer<typeof ClusterDerivedStateSchema>;
export type Operation = z.infer<typeof OperationSchema>;
export type AuditLog = z.infer<typeof AuditLogSchema>;
export type PlanTier = z.infer<typeof PlanTierSchema>;
export type Environment = z.infer<typeof EnvironmentSchema>;
export type Engine = z.infer<typeof EngineSchema>;
export type Provider = z.infer<typeof ProviderSchema>;
export type SizeTier = z.infer<typeof SizeTierSchema>;
export type Intent = z.infer<typeof IntentSchema>;
export type AccessMode = z.infer<typeof AccessModeSchema>;
export type OperationType = z.infer<typeof OperationTypeSchema>;
export type OperationStatus = z.infer<typeof OperationStatusSchema>;
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;
export type CreateClusterInput = z.infer<typeof CreateClusterInputSchema>;
export type UpdateClusterInput = z.infer<typeof UpdateClusterInputSchema>;
export type CreateOperationInput = z.infer<typeof CreateOperationInputSchema>;
export type ProvisioningStep = z.infer<typeof ProvisioningStepSchema>;
export type ClusterProvisioningState = z.infer<typeof ClusterProvisioningStateSchema>;
