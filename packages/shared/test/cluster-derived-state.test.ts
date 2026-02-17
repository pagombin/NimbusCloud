import { describe, expect, it } from "vitest";

import {
  CreateClusterInputSchema,
  UNSAFE_ALLOWLIST_CONFIRMATION,
  deriveClusterState,
  type Cluster
} from "../src";

const now = "2026-02-17T10:00:00.000Z";

function makeCluster(overrides: Partial<Cluster> = {}): Cluster {
  return {
    id: "clu_1",
    projectId: "proj_1",
    name: "orders-primary",
    engine: "postgres",
    provider: "aws",
    regions: ["us-east-1"],
    sizeTier: "small",
    intent: "high_availability",
    accessMode: "private_only",
    ipAllowlist: [],
    status: "READY",
    maintenanceWindow: "Sun 02:00-03:00 UTC",
    tlsEnforced: true,
    createdAt: now,
    updatedAt: now,
    ...overrides
  };
}

describe("deriveClusterState", () => {
  it("returns intent-aware warnings and safety hints", () => {
    const result = deriveClusterState(
      makeCluster({
        accessMode: "public_guarded",
        regions: ["us-east-1"]
      })
    );

    expect(result.primaryRegion).toBe("us-east-1");
    expect(result.isMultiRegion).toBe(false);
    expect(result.warnings).toContain(
      "Single-region topology limits resilience. Consider adding a secondary region for failover."
    );
    expect(result.warnings).toContain(
      "Public endpoint enabled with guardrails. Keep allowlists narrow and monitor access continuously."
    );
  });
});

describe("CreateClusterInputSchema", () => {
  it("rejects 0.0.0.0/0 without explicit confirmation", () => {
    const result = CreateClusterInputSchema.safeParse({
      name: "payments-cluster",
      engine: "mongodb",
      provider: "aws",
      regions: ["us-east-1"],
      sizeTier: "medium",
      intent: "fastest_writes",
      accessMode: "public_guarded",
      ipAllowlist: ["0.0.0.0/0"]
    });

    expect(result.success).toBe(false);
  });

  it("accepts 0.0.0.0/0 with explicit acknowledgement", () => {
    const result = CreateClusterInputSchema.safeParse({
      name: "payments-cluster",
      engine: "mongodb",
      provider: "aws",
      regions: ["us-east-1"],
      sizeTier: "medium",
      intent: "fastest_writes",
      accessMode: "public_guarded",
      ipAllowlist: ["0.0.0.0/0"],
      dangerouslyAllowAnyIpv4: true,
      confirmationText: UNSAFE_ALLOWLIST_CONFIRMATION
    });

    expect(result.success).toBe(true);
  });
});
