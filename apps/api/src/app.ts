import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

import cors from "@fastify/cors";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import {
  ClusterProvisioningStateSchema,
  ClusterSchema,
  ClusterWithDerivedStateSchema,
  CreateClusterInputSchema,
  CreateOperationInputSchema,
  CreateProjectInputSchema,
  ListAuditLogsResponseSchema,
  ListClustersResponseSchema,
  ListOperationsResponseSchema,
  ListOrgsResponseSchema,
  ListProjectsResponseSchema,
  OperationResponseSchema,
  ProvisioningStepCatalog,
  ProjectResponseSchema,
  UNSAFE_ALLOWLIST_CONFIRMATION,
  UpdateClusterInputSchema,
  deriveClusterState,
  type OperationType
} from "@nimbusdb/shared";
import { z } from "zod";

import { LifecycleSimulator } from "./simulator";
import { DataStore, createInitialProvisioningState, currentIsoTimestamp } from "./store";

const IdParamSchema = z.object({
  orgId: z.string().min(1).optional(),
  projectId: z.string().min(1).optional(),
  clusterId: z.string().min(1).optional()
});

const AuditLogQuerySchema = z.object({
  orgId: z.string().min(1).optional(),
  projectId: z.string().min(1).optional(),
  clusterId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(250).default(100)
});

function parseOrReply<T>(schema: z.ZodType<T>, payload: unknown, reply: FastifyReply): T | null {
  const result = schema.safeParse(payload);
  if (!result.success) {
    void reply.status(400).send({
      message: "Validation failed",
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message
      }))
    });
    return null;
  }
  return result.data;
}

function defaultOperationImpact(type: OperationType): string {
  switch (type) {
    case "rolling_restart":
      return "Restarts nodes in sequence; brief connection retries may occur.";
    case "stepdown_primary":
      return "Forces primary election; short write interruption expected.";
    case "resize_cluster":
      return "Adjusts compute/storage tier; can affect latency during rebalancing.";
    case "add_region":
      return "Adds regional replica footprint; replication catch-up may increase lag temporarily.";
    case "add_read_replica":
      return "Creates additional read node; no write path impact expected.";
    case "simulate_failover":
      return "Exercises failover path; expect brief write/read turbulence.";
    case "rotate_credentials":
      return "Rotates service credentials with staged cutover.";
    case "update_ip_allowlist":
      return "Updates ingress network policy; blocked clients lose access immediately.";
    case "restore_backup":
      return "Restores data from backup into a recovery target; performance may degrade during sync.";
    case "delete_cluster":
      return "Irreversible operation that tears down cluster data-plane resources.";
    default:
      return "Cluster operation queued.";
  }
}

function buildTerminalProvisioningState(clusterId: string, clusterStatus: "READY" | "ERROR") {
  const now = currentIsoTimestamp();
  return ClusterProvisioningStateSchema.parse({
    clusterId,
    clusterStatus,
    steps: ProvisioningStepCatalog.map((step) => ({
      id: step.id,
      label: step.label,
      status: clusterStatus === "READY" ? "SUCCEEDED" : "FAILED",
      startedAt: now,
      completedAt: now,
      friendlyExplanation: step.friendlyExplanation,
      technicalDetails: [...step.technicalDetails],
      errorMessage:
        clusterStatus === "ERROR"
          ? "Cluster entered ERROR state. Investigate operation and infrastructure logs."
          : undefined
    })),
    updatedAt: now
  });
}

function addAuditFromCluster(
  store: DataStore,
  clusterId: string,
  action: string,
  actor = "api-user",
  metadata: Record<string, string> = {}
): void {
  const cluster = store.data.clusters.find((item) => item.id === clusterId);
  if (!cluster) {
    return;
  }

  const project = store.data.projects.find((item) => item.id === cluster.projectId);
  if (!project) {
    return;
  }

  const org = store.data.orgs.find((item) => item.id === project.orgId);
  if (!org) {
    return;
  }

  store.data.auditLogs.unshift({
    id: `audit_${randomUUID()}`,
    orgId: org.id,
    projectId: project.id,
    clusterId: cluster.id,
    actor,
    action,
    timestamp: currentIsoTimestamp(),
    metadata
  });
}

export interface NimbusAppOptions {
  dataFilePath?: string;
  failureRate?: number;
  simulationEnabled?: boolean;
  tickIntervalMs?: number;
  provisioningStepDurationMs?: number;
  operationPhaseDurationMs?: number;
}

export interface NimbusAppHandle {
  app: FastifyInstance;
  store: DataStore;
  simulator: LifecycleSimulator;
  close: () => Promise<void>;
}

export async function createNimbusApp(options: NimbusAppOptions = {}): Promise<NimbusAppHandle> {
  const app = Fastify({
    logger: true
  });
  await app.register(cors, { origin: true });

  const dataFilePath = options.dataFilePath ?? resolve(process.cwd(), "data", "store.json");
  const store = new DataStore(dataFilePath);
  await store.load();

  const simulator = new LifecycleSimulator(store, {
    failureRate: options.failureRate,
    tickIntervalMs: options.tickIntervalMs,
    operationPhaseDurationMs: options.operationPhaseDurationMs,
    provisioningStepDurationMs: options.provisioningStepDurationMs
  });
  if (options.simulationEnabled ?? true) {
    simulator.start();
  }

  app.get("/health", async () => ({
    service: "nimbusdb-api",
    status: "ok",
    timestamp: currentIsoTimestamp()
  }));

  app.get("/orgs", async (_request, reply) => {
    const payload = ListOrgsResponseSchema.parse({ orgs: store.data.orgs });
    return reply.send(payload);
  });

  app.get("/orgs/:orgId/projects", async (request, reply) => {
    const params = parseOrReply(IdParamSchema, request.params, reply);
    if (!params || !params.orgId) {
      return;
    }

    const org = store.data.orgs.find((item) => item.id === params.orgId);
    if (!org) {
      return reply.status(404).send({ message: `Org not found: ${params.orgId}` });
    }

    const projects = store.data.projects.filter((item) => item.orgId === params.orgId);
    const payload = ListProjectsResponseSchema.parse({ projects });
    return reply.send(payload);
  });

  app.post("/projects", async (request, reply) => {
    const body = parseOrReply(CreateProjectInputSchema, request.body, reply);
    if (!body) {
      return;
    }

    const org = store.data.orgs.find((item) => item.id === body.orgId);
    if (!org) {
      return reply.status(404).send({ message: `Org not found: ${body.orgId}` });
    }

    const project = {
      id: `proj_${randomUUID()}`,
      orgId: body.orgId,
      name: body.name,
      environment: body.environment,
      createdAt: currentIsoTimestamp()
    };

    store.data.projects.unshift(project);
    store.data.auditLogs.unshift({
      id: `audit_${randomUUID()}`,
      orgId: org.id,
      projectId: project.id,
      actor: "api-user",
      action: "project.created",
      timestamp: currentIsoTimestamp(),
      metadata: {
        projectName: project.name
      }
    });

    await store.save();
    return reply.status(201).send(ProjectResponseSchema.parse({ project }));
  });

  app.get("/projects/:projectId/clusters", async (request, reply) => {
    const params = parseOrReply(IdParamSchema, request.params, reply);
    if (!params || !params.projectId) {
      return;
    }

    const project = store.data.projects.find((item) => item.id === params.projectId);
    if (!project) {
      return reply.status(404).send({ message: `Project not found: ${params.projectId}` });
    }

    const clusters = store.data.clusters
      .filter((item) => item.projectId === params.projectId)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    return reply.send(ListClustersResponseSchema.parse({ clusters }));
  });

  app.post("/projects/:projectId/clusters", async (request, reply) => {
    const params = parseOrReply(IdParamSchema, request.params, reply);
    if (!params || !params.projectId) {
      return;
    }

    const project = store.data.projects.find((item) => item.id === params.projectId);
    if (!project) {
      return reply.status(404).send({ message: `Project not found: ${params.projectId}` });
    }

    const body = parseOrReply(CreateClusterInputSchema, request.body, reply);
    if (!body) {
      return;
    }

    const now = currentIsoTimestamp();
    const cluster = ClusterSchema.parse({
      id: `clu_${randomUUID()}`,
      projectId: params.projectId,
      name: body.name,
      engine: body.engine,
      provider: body.provider,
      regions: body.regions,
      sizeTier: body.sizeTier,
      intent: body.intent,
      accessMode: body.accessMode,
      ipAllowlist: body.ipAllowlist,
      status: "PROVISIONING",
      maintenanceWindow: "Sun 02:00-03:00 UTC",
      tlsEnforced: body.tlsEnforced,
      createdAt: now,
      updatedAt: now
    });

    store.data.clusters.unshift(cluster);
    store.data.provisioningStates[cluster.id] = createInitialProvisioningState(cluster.id);
    addAuditFromCluster(store, cluster.id, "cluster.created");
    await store.save();

    return reply.status(201).send(
      ClusterWithDerivedStateSchema.parse({
        cluster,
        derivedState: deriveClusterState(cluster)
      })
    );
  });

  app.get("/clusters/:clusterId", async (request, reply) => {
    const params = parseOrReply(IdParamSchema, request.params, reply);
    if (!params || !params.clusterId) {
      return;
    }

    const cluster = store.data.clusters.find((item) => item.id === params.clusterId);
    if (!cluster) {
      return reply.status(404).send({ message: `Cluster not found: ${params.clusterId}` });
    }

    return reply.send(
      ClusterWithDerivedStateSchema.parse({
        cluster,
        derivedState: deriveClusterState(cluster)
      })
    );
  });

  app.patch("/clusters/:clusterId", async (request, reply) => {
    const params = parseOrReply(IdParamSchema, request.params, reply);
    if (!params || !params.clusterId) {
      return;
    }
    const body = parseOrReply(UpdateClusterInputSchema, request.body, reply);
    if (!body) {
      return;
    }

    const cluster = store.data.clusters.find((item) => item.id === params.clusterId);
    if (!cluster) {
      return reply.status(404).send({ message: `Cluster not found: ${params.clusterId}` });
    }

    const nextAccessMode = body.accessMode ?? cluster.accessMode;
    const nextAllowlist = body.ipAllowlist ?? cluster.ipAllowlist;
    if (nextAllowlist.includes("0.0.0.0/0")) {
      if (nextAccessMode !== "public_guarded") {
        return reply.status(400).send({
          message: "0.0.0.0/0 requires public_guarded access mode."
        });
      }
      if (
        body.dangerouslyAllowAnyIpv4 !== true ||
        body.confirmationText !== UNSAFE_ALLOWLIST_CONFIRMATION
      ) {
        return reply.status(400).send({
          message: `Type "${UNSAFE_ALLOWLIST_CONFIRMATION}" and acknowledge risk to allow 0.0.0.0/0.`
        });
      }
    }

    if (body.name) {
      cluster.name = body.name;
    }
    if (body.sizeTier) {
      cluster.sizeTier = body.sizeTier;
    }
    if (body.accessMode) {
      cluster.accessMode = body.accessMode;
    }
    if (body.ipAllowlist) {
      cluster.ipAllowlist = body.ipAllowlist;
    }
    if (body.maintenanceWindow) {
      cluster.maintenanceWindow = body.maintenanceWindow;
    }
    cluster.updatedAt = currentIsoTimestamp();

    addAuditFromCluster(store, cluster.id, "cluster.updated");
    await store.save();

    return reply.send(
      ClusterWithDerivedStateSchema.parse({
        cluster,
        derivedState: deriveClusterState(cluster)
      })
    );
  });

  app.get("/clusters/:clusterId/provisioning", async (request, reply) => {
    const params = parseOrReply(IdParamSchema, request.params, reply);
    if (!params || !params.clusterId) {
      return;
    }

    const cluster = store.data.clusters.find((item) => item.id === params.clusterId);
    if (!cluster) {
      return reply.status(404).send({ message: `Cluster not found: ${params.clusterId}` });
    }

    if (!store.data.provisioningStates[cluster.id]) {
      if (cluster.status === "READY" || cluster.status === "ERROR") {
        store.data.provisioningStates[cluster.id] = buildTerminalProvisioningState(
          cluster.id,
          cluster.status
        );
      } else {
        store.data.provisioningStates[cluster.id] = createInitialProvisioningState(cluster.id);
      }
      await store.save();
    }

    const state = store.data.provisioningStates[cluster.id];
    return reply.send(state);
  });

  app.post("/clusters/:clusterId/operations", async (request, reply) => {
    const params = parseOrReply(IdParamSchema, request.params, reply);
    if (!params || !params.clusterId) {
      return;
    }
    const body = parseOrReply(CreateOperationInputSchema, request.body, reply);
    if (!body) {
      return;
    }

    const cluster = store.data.clusters.find((item) => item.id === params.clusterId);
    if (!cluster) {
      return reply.status(404).send({ message: `Cluster not found: ${params.clusterId}` });
    }

    const timestamp = currentIsoTimestamp();
    const operation = {
      id: `op_${randomUUID()}`,
      clusterId: cluster.id,
      type: body.type,
      requestedBy: body.requestedBy,
      requestedAt: timestamp,
      status: "PENDING" as const,
      impactSummary: body.impactSummary ?? defaultOperationImpact(body.type),
      auditTrail: [
        {
          timestamp,
          actor: body.requestedBy,
          message: "Operation request accepted by control plane."
        }
      ]
    };

    store.data.operations.unshift(operation);
    addAuditFromCluster(store, cluster.id, "cluster.operation.created", body.requestedBy, {
      operationId: operation.id,
      type: operation.type
    });
    await store.save();

    return reply.status(201).send(OperationResponseSchema.parse({ operation }));
  });

  app.get("/clusters/:clusterId/operations", async (request, reply) => {
    const params = parseOrReply(IdParamSchema, request.params, reply);
    if (!params || !params.clusterId) {
      return;
    }

    const cluster = store.data.clusters.find((item) => item.id === params.clusterId);
    if (!cluster) {
      return reply.status(404).send({ message: `Cluster not found: ${params.clusterId}` });
    }

    const operations = store.data.operations
      .filter((item) => item.clusterId === cluster.id)
      .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));
    return reply.send(ListOperationsResponseSchema.parse({ operations }));
  });

  app.get("/audit-logs", async (request, reply) => {
    const query = parseOrReply(AuditLogQuerySchema, request.query, reply);
    if (!query) {
      return;
    }

    const auditLogs = store.data.auditLogs
      .filter((log) => {
        if (query.orgId && log.orgId !== query.orgId) {
          return false;
        }
        if (query.projectId && log.projectId !== query.projectId) {
          return false;
        }
        if (query.clusterId && log.clusterId !== query.clusterId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
      .slice(0, query.limit);

    return reply.send(ListAuditLogsResponseSchema.parse({ auditLogs }));
  });

  const close = async () => {
    simulator.stop();
    await app.close();
  };

  app.addHook("onClose", async () => {
    simulator.stop();
  });

  return {
    app,
    store,
    simulator,
    close
  };
}
