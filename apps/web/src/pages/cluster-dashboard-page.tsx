import { useEffect, useMemo, useState } from "react";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  UNSAFE_ALLOWLIST_CONFIRMATION,
  type CreateOperationInput,
  type OperationType
} from "@nimbusdb/shared";
import {
  Activity,
  AlertTriangle,
  Database,
  KeyRound,
  RefreshCw,
  Shield,
  Trash2
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";

import { getAuditLogs, getCluster, getOperations, patchCluster, createOperation } from "@/lib/api";
import { formatDateTime, formatRelative, titleCase } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

interface OperationCatalogEntry {
  type: OperationType;
  title: string;
  description: string;
  impact: string;
  guardrail: string;
}

const OPERATION_CATALOG: OperationCatalogEntry[] = [
  {
    type: "rolling_restart",
    title: "Rolling restart",
    description: "Restarts nodes one by one to pick up runtime or config changes.",
    impact: "Brief connection retries on each node handoff.",
    guardrail: "Never restarts all nodes at once."
  },
  {
    type: "stepdown_primary",
    title: "Step down primary",
    description: "Forces a primary role transition to test election safety.",
    impact: "Short write interruption while leader election completes.",
    guardrail: "Blocked if cluster is not in healthy state."
  },
  {
    type: "resize_cluster",
    title: "Resize cluster",
    description: "Adjusts compute and memory tier to handle higher or lower load.",
    impact: "Latency may vary during rebalance.",
    guardrail: "Safe sequencing to preserve quorum."
  },
  {
    type: "add_region",
    title: "Add region",
    description: "Adds secondary region footprint for failover or global reads.",
    impact: "Replication catch-up can temporarily increase lag.",
    guardrail: "Runs consistency checks before traffic shift."
  },
  {
    type: "add_read_replica",
    title: "Add read replica",
    description: "Adds read capacity without changing write authority.",
    impact: "No write-path interruption expected.",
    guardrail: "Replica remains out of serving pool until healthy."
  },
  {
    type: "simulate_failover",
    title: "Simulate failover",
    description: "Exercises failover path to validate readiness.",
    impact: "Transient DEGRADED status while failover executes.",
    guardrail: "Auto-reverts cluster health on completion."
  },
  {
    type: "rotate_credentials",
    title: "Rotate credentials",
    description: "Issues new service credentials and stages revocation.",
    impact: "Client sessions may need credential refresh.",
    guardrail: "Old credential grace window preserves continuity."
  },
  {
    type: "update_ip_allowlist",
    title: "Update IP allowlist",
    description: "Applies ingress policy updates for public guarded access.",
    impact: "Blocked clients lose access immediately.",
    guardrail: "Wide-open ranges require explicit confirmation."
  },
  {
    type: "restore_backup",
    title: "Restore backup",
    description: "Restores data from backup into recovery target.",
    impact: "Recovery workload can reduce spare capacity.",
    guardrail: "Restore runs as isolated operation with audit log."
  },
  {
    type: "delete_cluster",
    title: "Delete cluster",
    description: "Irreversibly removes cluster data-plane resources.",
    impact: "Permanent service and data loss.",
    guardrail: "Must pass typed confirmation before execution."
  }
];

function statusVariant(status: string): "success" | "warning" | "destructive" | "outline" {
  if (status === "READY") {
    return "success";
  }
  if (status === "PROVISIONING" || status === "DEGRADED") {
    return "warning";
  }
  if (status === "ERROR" || status === "DELETING") {
    return "destructive";
  }
  return "outline";
}

function metricProfile(clusterName: string, sizeTier: string) {
  const hash = Array.from(clusterName).reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const baseline = sizeTier === "large" ? 1 : sizeTier === "medium" ? 1.4 : 1.8;
  const p50 = Math.round((9 + (hash % 11)) * baseline);
  const p95 = Math.round(p50 * 2.6);
  const lag = Math.round((hash % 8) * baseline);
  const connections = sizeTier === "large" ? 620 : sizeTier === "medium" ? 280 : 90;
  const cache = sizeTier === "large" ? 95 : sizeTier === "medium" ? 89 : 79;
  return { p50, p95, lag, connections, cache };
}

export function ClusterDashboardPage() {
  const { clusterId } = useParams<{ clusterId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [operationModalType, setOperationModalType] = useState<OperationType | null>(null);
  const [operationRequestedBy, setOperationRequestedBy] = useState("platform-engineer@nimbus.local");
  const [operationImpactSummary, setOperationImpactSummary] = useState("");
  const [securityAllowlistDraft, setSecurityAllowlistDraft] = useState<string[]>([]);
  const [newAllowlistEntry, setNewAllowlistEntry] = useState("");
  const [allowlistConfirmation, setAllowlistConfirmation] = useState("");
  const [allowlistAcknowledged, setAllowlistAcknowledged] = useState(false);
  const [restoreContext, setRestoreContext] = useState("latest successful snapshot");
  const [renameDraft, setRenameDraft] = useState("");
  const [maintenanceWindowDraft, setMaintenanceWindowDraft] = useState("Sun 02:00-03:00 UTC");
  const [deleteConfirmationText, setDeleteConfirmationText] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clusterQuery = useQuery({
    queryKey: ["cluster", clusterId],
    queryFn: () => getCluster(clusterId as string),
    enabled: Boolean(clusterId),
    refetchInterval: 4000
  });

  const operationsQuery = useQuery({
    queryKey: ["operations", clusterId],
    queryFn: () => getOperations(clusterId as string),
    enabled: Boolean(clusterId),
    refetchInterval: 2500
  });

  const auditLogsQuery = useQuery({
    queryKey: ["audit-logs", clusterId],
    queryFn: () => getAuditLogs({ clusterId: clusterId as string, limit: 40 }),
    enabled: Boolean(clusterId),
    refetchInterval: 5000
  });

  useEffect(() => {
    if (!clusterQuery.data) {
      return;
    }
    setSecurityAllowlistDraft(clusterQuery.data.cluster.ipAllowlist);
    setRenameDraft(clusterQuery.data.cluster.name);
    setMaintenanceWindowDraft(clusterQuery.data.cluster.maintenanceWindow);
  }, [
    clusterQuery.data?.cluster.ipAllowlist,
    clusterQuery.data?.cluster.maintenanceWindow,
    clusterQuery.data?.cluster.name
  ]);

  useEffect(() => {
    if (clusterQuery.data?.cluster.status === "PROVISIONING" && clusterId) {
      navigate(`/clusters/${clusterId}/provisioning`);
    }
  }, [clusterId, clusterQuery.data?.cluster.status, navigate]);

  const submitOperationMutation = useMutation({
    mutationFn: async (input: CreateOperationInput) => createOperation(clusterId as string, input),
    onSuccess: async () => {
      setOperationModalType(null);
      setOperationImpactSummary("");
      await queryClient.invalidateQueries({ queryKey: ["operations", clusterId] });
      await queryClient.invalidateQueries({ queryKey: ["audit-logs", clusterId] });
    }
  });

  const patchClusterMutation = useMutation({
    mutationFn: (input: Parameters<typeof patchCluster>[1]) => patchCluster(clusterId as string, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["cluster", clusterId] });
      await queryClient.invalidateQueries({ queryKey: ["clusters"] });
      await queryClient.invalidateQueries({ queryKey: ["audit-logs", clusterId] });
    }
  });

  const cluster = clusterQuery.data?.cluster;
  const derived = clusterQuery.data?.derivedState;
  const metrics = useMemo(() => {
    if (!cluster) {
      return null;
    }
    return metricProfile(cluster.name, cluster.sizeTier);
  }, [cluster]);

  const selectedOperation = OPERATION_CATALOG.find((entry) => entry.type === operationModalType) ?? null;
  const allowlistHasGlobalRange = securityAllowlistDraft.includes("0.0.0.0/0");

  if (!cluster || !derived) {
    return <div className="text-sm text-muted-foreground">Loading cluster...</div>;
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{cluster.name}</h1>
          <p className="text-sm text-muted-foreground">
            {cluster.engine} on {cluster.provider} • {cluster.regions.join(", ")}
          </p>
        </div>
        <Badge variant={statusVariant(cluster.status)}>{cluster.status}</Badge>
      </header>

      {errorMessage ? (
        <div className="rounded-md border border-red-500/40 bg-red-600/10 p-3 text-sm text-red-200">
          {errorMessage}
        </div>
      ) : null}

      <Tabs defaultValue="overview">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="topology">Topology</TabsTrigger>
          <TabsTrigger value="operations">Operations</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="backups">Backups</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>Health state</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p>
                  Current state: <span className="text-foreground">{cluster.status}</span>
                </p>
                <p>Primary region: {derived.primaryRegion}</p>
                <p>Multi-region: {derived.isMultiRegion ? "Yes" : "No"}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Write / read behavior</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p>{derived.writeBehavior}</p>
                <p>{derived.readBehavior}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>DR posture</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p>RPO: {derived.rpo}</p>
                <p>RTO: {derived.rto}</p>
                <p>{derived.latencyHint}</p>
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Quick actions</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setOperationModalType("simulate_failover")}>
                <RefreshCw className="h-4 w-4" />
                Simulate failover
              </Button>
              <Button variant="secondary" onClick={() => setOperationModalType("rotate_credentials")}>
                <KeyRound className="h-4 w-4" />
                Rotate credentials
              </Button>
              <Button variant="outline" onClick={() => setOperationModalType("rolling_restart")}>
                <Activity className="h-4 w-4" />
                Rolling restart
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="performance" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card>
              <CardHeader>
                <CardTitle>Latency p50 / p95</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xl font-semibold">
                  {metrics?.p50}ms / {metrics?.p95}ms
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Good looks like p95 under 2-3x p50 for stable workloads.
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Replication lag</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xl font-semibold">{metrics?.lag}ms</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Sustained lag above 500ms should trigger topology review.
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Connections</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xl font-semibold">{metrics?.connections}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Maintain headroom to absorb failover spikes.
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Cache efficiency</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xl font-semibold">{metrics?.cache}%</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Above 85% is generally healthy for mixed read/write services.
                </p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="topology" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Regional layout</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {cluster.regions.map((region, index) => (
                <div key={region} className="rounded-md border border-border p-3 text-sm">
                  <p className="font-medium">
                    {region} {index === 0 ? "(primary region)" : "(secondary region)"}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    Node roles: {index === 0 ? "primary + local replica" : "replica/standby"}
                  </p>
                </div>
              ))}
              <div className="rounded-md border border-border bg-secondary/20 p-3 text-sm text-muted-foreground">
                {cluster.engine === "mongodb"
                  ? "MongoDB uses replica-set elections. Avoid forcing topology changes during peak write periods."
                  : cluster.engine === "postgres"
                    ? "Postgres remains single-writer. Promote standbys only through controlled failover paths."
                    : "MySQL replicas are read-oriented. Validate replica lag before routing critical reads."}
              </div>
              <Button variant="outline" onClick={() => setOperationModalType("add_region")}>
                Add region safely
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="operations" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Operation catalog</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 lg:grid-cols-2">
              {OPERATION_CATALOG.map((operation) => (
                <div key={operation.type} className="rounded-md border border-border p-3 text-sm">
                  <p className="font-semibold">{operation.title}</p>
                  <p className="mt-1 text-muted-foreground">{operation.description}</p>
                  <p className="mt-2 text-xs text-muted-foreground">Impact: {operation.impact}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Guardrail: {operation.guardrail}</p>
                  <Button
                    className="mt-3"
                    size="sm"
                    variant={operation.type === "delete_cluster" ? "destructive" : "secondary"}
                    onClick={() => setOperationModalType(operation.type)}
                  >
                    Run operation
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Operation progress</CardTitle>
            </CardHeader>
            <CardContent>
              {operationsQuery.data && operationsQuery.data.length > 0 ? (
                <div className="space-y-2">
                  {operationsQuery.data.map((operation) => (
                    <div
                      key={operation.id}
                      className="flex flex-wrap items-center justify-between rounded-md border border-border bg-secondary/30 px-3 py-2 text-sm"
                    >
                      <div>
                        <p className="font-medium">{titleCase(operation.type)}</p>
                        <p className="text-xs text-muted-foreground">{operation.impactSummary}</p>
                      </div>
                      <div className="text-right">
                        <Badge
                          variant={
                            operation.status === "SUCCEEDED"
                              ? "success"
                              : operation.status === "FAILED"
                                ? "destructive"
                                : operation.status === "RUNNING" || operation.status === "PENDING"
                                  ? "warning"
                                  : "outline"
                          }
                        >
                          {operation.status}
                        </Badge>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatRelative(operation.requestedAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No operations yet for this cluster.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Network access</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p>
                  Access mode: <Badge variant="outline">{cluster.accessMode}</Badge>
                </p>
                <div className="flex gap-2">
                  <Input
                    value={newAllowlistEntry}
                    onChange={(event) => setNewAllowlistEntry(event.target.value)}
                    placeholder="203.0.113.10/32"
                  />
                  <Button
                    variant="outline"
                    onClick={() => {
                      const trimmed = newAllowlistEntry.trim();
                      if (!trimmed) {
                        return;
                      }
                      setSecurityAllowlistDraft((current) =>
                        current.includes(trimmed) ? current : [...current, trimmed]
                      );
                      setNewAllowlistEntry("");
                    }}
                  >
                    Add
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {securityAllowlistDraft.length > 0 ? (
                    securityAllowlistDraft.map((cidr) => (
                      <button
                        key={cidr}
                        type="button"
                        onClick={() =>
                          setSecurityAllowlistDraft((current) => current.filter((item) => item !== cidr))
                        }
                        className="rounded-full border border-border px-3 py-1 text-xs hover:bg-muted"
                      >
                        {cidr} ×
                      </button>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Empty list means no public CIDR ingress is configured.
                    </span>
                  )}
                </div>
                {allowlistHasGlobalRange ? (
                  <div className="space-y-2 rounded-md border border-red-500/40 bg-red-600/10 p-3 text-red-100">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <AlertTriangle className="h-4 w-4" />
                      0.0.0.0/0 requires explicit acknowledgement.
                    </p>
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={allowlistAcknowledged}
                        onChange={(event) => setAllowlistAcknowledged(event.target.checked)}
                      />
                      I acknowledge global internet exposure risk.
                    </label>
                    <Input
                      value={allowlistConfirmation}
                      onChange={(event) => setAllowlistConfirmation(event.target.value)}
                      placeholder={`Type "${UNSAFE_ALLOWLIST_CONFIRMATION}"`}
                    />
                  </div>
                ) : null}
                <Button
                  onClick={async () => {
                    try {
                      setErrorMessage(null);
                      await patchClusterMutation.mutateAsync({
                        ipAllowlist: securityAllowlistDraft,
                        accessMode: cluster.accessMode,
                        dangerouslyAllowAnyIpv4: allowlistHasGlobalRange
                          ? allowlistAcknowledged
                          : undefined,
                        confirmationText: allowlistHasGlobalRange ? allowlistConfirmation : undefined
                      });
                      setOperationModalType("update_ip_allowlist");
                    } catch (error) {
                      setErrorMessage((error as Error).message);
                    }
                  }}
                  disabled={patchClusterMutation.isPending}
                >
                  Apply allowlist changes
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Identity & transport</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-green-300" />
                  TLS enforcement: {cluster.tlsEnforced ? "enabled" : "disabled"}
                </p>
                <div>
                  <p className="font-medium text-foreground">Users / roles (mock)</p>
                  <ul className="mt-1 space-y-1">
                    <li>app_writer • readWrite</li>
                    <li>analytics_reader • readOnly</li>
                    <li>ops_admin • dbAdmin</li>
                  </ul>
                </div>
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Audit log viewer</CardTitle>
            </CardHeader>
            <CardContent>
              {auditLogsQuery.data && auditLogsQuery.data.length > 0 ? (
                <div className="space-y-2">
                  {auditLogsQuery.data.map((log) => (
                    <div key={log.id} className="rounded-md border border-border px-3 py-2 text-sm">
                      <p className="font-medium">{log.action}</p>
                      <p className="text-xs text-muted-foreground">
                        {log.actor} • {formatDateTime(log.timestamp)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No audit logs found for this cluster.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="backups" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Backup posture</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>Last snapshot: {formatDateTime(new Date(Date.now() - 2 * 3600 * 1000).toISOString())}</p>
              <p>Retention policy: 14 daily snapshots</p>
              <p>PITR window: 24 hours</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Restore wizard</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={restoreContext}
                onChange={(event) => setRestoreContext(event.target.value)}
                placeholder="Describe snapshot or restore context"
              />
              <Button
                onClick={() =>
                  submitOperationMutation.mutate({
                    type: "restore_backup",
                    requestedBy: operationRequestedBy,
                    impactSummary: `Restore requested for context: ${restoreContext}`
                  })
                }
              >
                Queue restore operation
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="settings" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>General settings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">Cluster name</span>
                <Input value={renameDraft} onChange={(event) => setRenameDraft(event.target.value)} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">Maintenance window</span>
                <Input
                  value={maintenanceWindowDraft}
                  onChange={(event) => setMaintenanceWindowDraft(event.target.value)}
                />
              </label>
              <Button
                onClick={() =>
                  patchClusterMutation.mutate({
                    name: renameDraft,
                    maintenanceWindow: maintenanceWindowDraft
                  })
                }
                disabled={patchClusterMutation.isPending}
              >
                Save settings
              </Button>
            </CardContent>
          </Card>
          <Card className="border-red-500/40 bg-red-600/5">
            <CardHeader>
              <CardTitle>Danger zone</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-red-200">
                Deleting a cluster is irreversible and schedules teardown of all data-plane resources.
              </p>
              <Input
                value={deleteConfirmationText}
                onChange={(event) => setDeleteConfirmationText(event.target.value)}
                placeholder={`Type cluster name (${cluster.name})`}
              />
              <Button
                variant="destructive"
                disabled={deleteConfirmationText !== cluster.name}
                onClick={() =>
                  submitOperationMutation.mutate({
                    type: "delete_cluster",
                    requestedBy: operationRequestedBy,
                    impactSummary: "Delete requested from settings danger zone."
                  })
                }
              >
                <Trash2 className="h-4 w-4" />
                Delete cluster
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(selectedOperation)} onOpenChange={(open) => !open && setOperationModalType(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selectedOperation?.title}</DialogTitle>
            <DialogDescription>{selectedOperation?.description}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p>
              <span className="font-semibold">Impact:</span> {selectedOperation?.impact}
            </p>
            <p>
              <span className="font-semibold">Guardrail:</span> {selectedOperation?.guardrail}
            </p>
            <label className="space-y-1">
              <span className="text-muted-foreground">Requested by</span>
              <Input
                value={operationRequestedBy}
                onChange={(event) => setOperationRequestedBy(event.target.value)}
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Impact summary override (optional)</span>
              <Textarea
                value={operationImpactSummary}
                onChange={(event) => setOperationImpactSummary(event.target.value)}
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOperationModalType(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (!selectedOperation) {
                    return;
                  }
                  submitOperationMutation.mutate({
                    type: selectedOperation.type,
                    requestedBy: operationRequestedBy,
                    impactSummary: operationImpactSummary || undefined
                  });
                }}
                disabled={submitOperationMutation.isPending}
              >
                <Database className="h-4 w-4" />
                {submitOperationMutation.isPending ? "Submitting..." : "Confirm operation"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
