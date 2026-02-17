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
  ProjectResponseSchema,
  UpdateClusterInputSchema,
  type CreateClusterInput,
  type CreateOperationInput,
  type CreateProjectInput,
  type UpdateClusterInput
} from "@nimbusdb/shared";
import { z } from "zod";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000";

class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function apiFetch<T>(path: string, init: RequestInit, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {})
    }
  });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const errorBody = (await response.json()) as { message?: string };
      if (errorBody.message) {
        message = errorBody.message;
      }
    } catch {
      // no-op
    }
    throw new ApiError(message, response.status);
  }

  const payload = (await response.json()) as unknown;
  return schema.parse(payload);
}

export async function getOrgs() {
  return (await apiFetch("/orgs", { method: "GET" }, ListOrgsResponseSchema)).orgs;
}

export async function getProjects(orgId: string) {
  return (
    await apiFetch(`/orgs/${orgId}/projects`, { method: "GET" }, ListProjectsResponseSchema)
  ).projects;
}

export async function createProject(input: CreateProjectInput) {
  const payload = CreateProjectInputSchema.parse(input);
  return (
    await apiFetch(
      "/projects",
      {
        method: "POST",
        body: JSON.stringify(payload)
      },
      ProjectResponseSchema
    )
  ).project;
}

export async function getClusters(projectId: string) {
  return (
    await apiFetch(
      `/projects/${projectId}/clusters`,
      {
        method: "GET"
      },
      ListClustersResponseSchema
    )
  ).clusters;
}

export async function createCluster(projectId: string, input: CreateClusterInput) {
  const payload = CreateClusterInputSchema.parse(input);
  return apiFetch(
    `/projects/${projectId}/clusters`,
    {
      method: "POST",
      body: JSON.stringify(payload)
    },
    ClusterWithDerivedStateSchema
  );
}

export async function getCluster(clusterId: string) {
  return apiFetch(`/clusters/${clusterId}`, { method: "GET" }, ClusterWithDerivedStateSchema);
}

export async function patchCluster(clusterId: string, input: UpdateClusterInput) {
  const payload = UpdateClusterInputSchema.parse(input);
  return apiFetch(
    `/clusters/${clusterId}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload)
    },
    ClusterWithDerivedStateSchema
  );
}

export async function getClusterProvisioning(clusterId: string) {
  return apiFetch(
    `/clusters/${clusterId}/provisioning`,
    {
      method: "GET"
    },
    ClusterProvisioningStateSchema
  );
}

export async function createOperation(clusterId: string, input: CreateOperationInput) {
  const payload = CreateOperationInputSchema.parse(input);
  return (
    await apiFetch(
      `/clusters/${clusterId}/operations`,
      {
        method: "POST",
        body: JSON.stringify(payload)
      },
      OperationResponseSchema
    )
  ).operation;
}

export async function getOperations(clusterId: string) {
  return (
    await apiFetch(
      `/clusters/${clusterId}/operations`,
      {
        method: "GET"
      },
      ListOperationsResponseSchema
    )
  ).operations;
}

const AuditLogQuerySchema = z.object({
  orgId: z.string().optional(),
  projectId: z.string().optional(),
  clusterId: z.string().optional(),
  limit: z.number().optional()
});

export async function getAuditLogs(input: z.infer<typeof AuditLogQuerySchema>) {
  const query = AuditLogQuerySchema.parse(input);
  const params = new URLSearchParams();
  if (query.orgId) {
    params.set("orgId", query.orgId);
  }
  if (query.projectId) {
    params.set("projectId", query.projectId);
  }
  if (query.clusterId) {
    params.set("clusterId", query.clusterId);
  }
  if (query.limit !== undefined) {
    params.set("limit", String(query.limit));
  }

  const queryString = params.toString();
  return (
    await apiFetch(
      `/audit-logs${queryString ? `?${queryString}` : ""}`,
      {
        method: "GET"
      },
      ListAuditLogsResponseSchema
    )
  ).auditLogs;
}

export type ApiCluster = z.infer<typeof ClusterSchema>;
