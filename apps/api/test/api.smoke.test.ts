import { rm } from "node:fs/promises";
import { resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createNimbusApp } from "../src/app";

const testStorePath = resolve(process.cwd(), "data", "store.test.json");

describe("NimbusDB API smoke test", () => {
  const state: {
    close?: () => Promise<void>;
    appInject?: Awaited<ReturnType<typeof createNimbusApp>>["app"]["inject"];
  } = {};

  beforeAll(async () => {
    await rm(testStorePath, { force: true });
    const nimbus = await createNimbusApp({
      dataFilePath: testStorePath,
      simulationEnabled: false,
      failureRate: 0
    });
    state.close = nimbus.close;
    state.appInject = nimbus.app.inject.bind(nimbus.app);
  });

  afterAll(async () => {
    if (state.close) {
      await state.close();
    }
    await rm(testStorePath, { force: true });
  });

  it("creates project and cluster, then enqueues operation", async () => {
    if (!state.appInject) {
      throw new Error("inject function not initialized");
    }

    const orgsResponse = await state.appInject({
      method: "GET",
      url: "/orgs"
    });
    expect(orgsResponse.statusCode).toBe(200);
    const orgsPayload = orgsResponse.json<{ orgs: Array<{ id: string }> }>();
    expect(orgsPayload.orgs.length).toBeGreaterThan(0);
    const orgId = orgsPayload.orgs[0].id;

    const projectResponse = await state.appInject({
      method: "POST",
      url: "/projects",
      payload: {
        orgId,
        name: "Smoke Test Project",
        environment: "dev"
      }
    });
    expect(projectResponse.statusCode).toBe(201);
    const projectId = projectResponse.json<{ project: { id: string } }>().project.id;

    const clusterResponse = await state.appInject({
      method: "POST",
      url: `/projects/${projectId}/clusters`,
      payload: {
        name: "smoke-cluster",
        engine: "mongodb",
        provider: "aws",
        regions: ["us-east-1"],
        sizeTier: "small",
        intent: "fastest_writes",
        accessMode: "private_only",
        ipAllowlist: []
      }
    });
    expect(clusterResponse.statusCode).toBe(201);
    const clusterId = clusterResponse.json<{ cluster: { id: string } }>().cluster.id;

    const provisioningResponse = await state.appInject({
      method: "GET",
      url: `/clusters/${clusterId}/provisioning`
    });
    expect(provisioningResponse.statusCode).toBe(200);
    const provisioningPayload = provisioningResponse.json<{
      steps: Array<{ id: string; status: string }>;
    }>();
    expect(provisioningPayload.steps[0]?.id).toBe("validation");

    const operationResponse = await state.appInject({
      method: "POST",
      url: `/clusters/${clusterId}/operations`,
      payload: {
        type: "rotate_credentials",
        requestedBy: "qa@nimbus.local"
      }
    });
    expect(operationResponse.statusCode).toBe(201);

    const operationsListResponse = await state.appInject({
      method: "GET",
      url: `/clusters/${clusterId}/operations`
    });
    expect(operationsListResponse.statusCode).toBe(200);
    const operationsPayload = operationsListResponse.json<{ operations: Array<{ type: string }> }>();
    expect(operationsPayload.operations[0]?.type).toBe("rotate_credentials");
  });
});
