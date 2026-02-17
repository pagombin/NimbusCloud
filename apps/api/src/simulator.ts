import { randomUUID } from "node:crypto";

import { type Cluster, type OperationType } from "@nimbusdb/shared";

import { currentIsoTimestamp, type DataStore } from "./store";

interface SimulatorOptions {
  tickIntervalMs?: number;
  provisioningStepDurationMs?: number;
  operationPhaseDurationMs?: number;
  failureRate?: number;
}

export class LifecycleSimulator {
  private interval: NodeJS.Timeout | undefined;
  private readonly tickIntervalMs: number;
  private readonly provisioningStepDurationMs: number;
  private readonly operationPhaseDurationMs: number;
  private readonly failureRate: number;

  constructor(
    private readonly store: DataStore,
    options: SimulatorOptions = {}
  ) {
    this.tickIntervalMs = options.tickIntervalMs ?? 2500;
    this.provisioningStepDurationMs = options.provisioningStepDurationMs ?? 4500;
    this.operationPhaseDurationMs = options.operationPhaseDurationMs ?? 4500;
    this.failureRate = options.failureRate ?? 0.07;
  }

  start(): void {
    if (this.interval) {
      return;
    }

    this.interval = setInterval(() => {
      void this.tick();
    }, this.tickIntervalMs);
  }

  stop(): void {
    if (!this.interval) {
      return;
    }
    clearInterval(this.interval);
    this.interval = undefined;
  }

  async tick(): Promise<void> {
    const provisioningChanged = this.advanceProvisioningStates();
    const operationsChanged = this.advanceOperations();

    if (provisioningChanged || operationsChanged) {
      await this.store.save();
    }
  }

  private advanceProvisioningStates(): boolean {
    const now = Date.now();
    let changed = false;

    for (const [clusterId, state] of Object.entries(this.store.data.provisioningStates)) {
      const cluster = this.store.data.clusters.find((item) => item.id === clusterId);
      if (!cluster || cluster.status !== "PROVISIONING") {
        continue;
      }

      const runningStepIndex = state.steps.findIndex((step) => step.status === "RUNNING");
      if (runningStepIndex === -1) {
        const nextPending = state.steps.findIndex((step) => step.status === "PENDING");
        if (nextPending >= 0) {
          const timestamp = currentIsoTimestamp();
          state.steps[nextPending].status = "RUNNING";
          state.steps[nextPending].startedAt = timestamp;
          state.updatedAt = timestamp;
          changed = true;
        }
        continue;
      }

      const runningStep = state.steps[runningStepIndex];
      const startedAtMs = Date.parse(runningStep.startedAt ?? state.updatedAt);
      if (Number.isNaN(startedAtMs) || now - startedAtMs < this.provisioningStepDurationMs) {
        continue;
      }

      const timestamp = currentIsoTimestamp();
      if (this.shouldFailProvisioningStep(runningStep.id)) {
        runningStep.status = "FAILED";
        runningStep.completedAt = timestamp;
        runningStep.errorMessage =
          "Provisioning guardrail failed. Retry after reviewing network/security policy constraints.";
        cluster.status = "ERROR";
        cluster.updatedAt = timestamp;
        state.clusterStatus = "ERROR";
        state.updatedAt = timestamp;
        this.recordClusterAudit(cluster, "cluster.provisioning.failed", {
          step: runningStep.id
        });
        changed = true;
        continue;
      }

      runningStep.status = "SUCCEEDED";
      runningStep.completedAt = timestamp;
      state.updatedAt = timestamp;
      this.recordClusterAudit(cluster, "cluster.provisioning.step_succeeded", {
        step: runningStep.id
      });

      const nextPendingStep = state.steps.find((step) => step.status === "PENDING");
      if (nextPendingStep) {
        nextPendingStep.status = "RUNNING";
        nextPendingStep.startedAt = timestamp;
      } else {
        cluster.status = "READY";
        cluster.updatedAt = timestamp;
        state.clusterStatus = "READY";
        this.recordClusterAudit(cluster, "cluster.provisioning.completed");
      }

      changed = true;
    }

    return changed;
  }

  private advanceOperations(): boolean {
    const now = Date.now();
    let changed = false;

    for (const operation of this.store.data.operations) {
      if (operation.status !== "PENDING" && operation.status !== "RUNNING") {
        continue;
      }

      const cluster = this.store.data.clusters.find((item) => item.id === operation.clusterId);
      if (!cluster) {
        operation.status = "CANCELLED";
        operation.auditTrail.push({
          timestamp: currentIsoTimestamp(),
          actor: "simulator",
          message: "Operation cancelled because cluster no longer exists."
        });
        changed = true;
        continue;
      }

      if (operation.status === "PENDING") {
        const requestedMs = Date.parse(operation.requestedAt);
        if (!Number.isNaN(requestedMs) && now - requestedMs < this.operationPhaseDurationMs / 2) {
          continue;
        }

        const timestamp = currentIsoTimestamp();
        operation.status = "RUNNING";
        operation.auditTrail.push({
          timestamp,
          actor: "simulator",
          message: "Operation entered RUNNING state."
        });

        if (operation.type === "simulate_failover") {
          cluster.status = "DEGRADED";
          cluster.updatedAt = timestamp;
        }

        this.recordClusterAudit(cluster, "cluster.operation.running", {
          operationId: operation.id,
          type: operation.type
        });
        changed = true;
        continue;
      }

      const lastTrailEvent = operation.auditTrail.at(-1);
      const runningSinceMs = Date.parse(lastTrailEvent?.timestamp ?? operation.requestedAt);
      if (!Number.isNaN(runningSinceMs) && now - runningSinceMs < this.operationPhaseDurationMs) {
        continue;
      }

      const timestamp = currentIsoTimestamp();
      if (this.shouldFailOperation(operation.type)) {
        operation.status = "FAILED";
        operation.auditTrail.push({
          timestamp,
          actor: "simulator",
          message:
            "Operation failed due to simulated infrastructure contention. Retry when capacity stabilizes."
        });

        if (operation.type === "simulate_failover") {
          cluster.status = "READY";
          cluster.updatedAt = timestamp;
        }

        this.recordClusterAudit(cluster, "cluster.operation.failed", {
          operationId: operation.id,
          type: operation.type
        });
        changed = true;
        continue;
      }

      operation.status = "SUCCEEDED";
      operation.auditTrail.push({
        timestamp,
        actor: "simulator",
        message: "Operation completed successfully."
      });
      this.applyOperationSideEffects(cluster, operation.type, timestamp);
      this.recordClusterAudit(cluster, "cluster.operation.succeeded", {
        operationId: operation.id,
        type: operation.type
      });
      changed = true;
    }

    return changed;
  }

  private applyOperationSideEffects(cluster: Cluster, type: OperationType, timestamp: string): void {
    cluster.updatedAt = timestamp;

    switch (type) {
      case "delete_cluster":
        cluster.status = "DELETING";
        break;
      case "simulate_failover":
        cluster.status = "READY";
        break;
      case "add_region":
        if (cluster.regions.length === 1) {
          cluster.regions = [...cluster.regions, this.suggestSecondaryRegion(cluster.regions[0])];
        }
        break;
      case "resize_cluster":
        cluster.sizeTier = cluster.sizeTier === "small" ? "medium" : cluster.sizeTier;
        break;
      default:
        break;
    }
  }

  private suggestSecondaryRegion(primaryRegion: string): string {
    if (primaryRegion.startsWith("us-east")) {
      return "us-west-2";
    }
    if (primaryRegion.startsWith("eu-west")) {
      return "eu-central-1";
    }
    if (primaryRegion.startsWith("ap-south")) {
      return "ap-southeast-1";
    }
    return "us-west-2";
  }

  private shouldFailProvisioningStep(stepId: string): boolean {
    if (this.failureRate <= 0) {
      return false;
    }

    const highRiskSteps = new Set(["infra_provisioning", "replication_setup", "health_checks"]);
    const adjustedRate = highRiskSteps.has(stepId) ? this.failureRate : this.failureRate / 5;
    return Math.random() < adjustedRate;
  }

  private shouldFailOperation(type: OperationType): boolean {
    if (this.failureRate <= 0) {
      return false;
    }

    const highRiskOperations = new Set<OperationType>(["restore_backup", "simulate_failover"]);
    const adjustedRate = highRiskOperations.has(type) ? this.failureRate : this.failureRate / 4;
    return Math.random() < adjustedRate;
  }

  private recordClusterAudit(cluster: Cluster, action: string, metadata?: Record<string, string>): void {
    const project = this.store.data.projects.find((item) => item.id === cluster.projectId);
    if (!project) {
      return;
    }
    const org = this.store.data.orgs.find((item) => item.id === project.orgId);
    if (!org) {
      return;
    }

    this.store.data.auditLogs.unshift({
      id: `audit_${randomUUID()}`,
      orgId: org.id,
      projectId: project.id,
      clusterId: cluster.id,
      actor: "simulator",
      action,
      timestamp: currentIsoTimestamp(),
      metadata: metadata ?? {}
    });
  }
}
