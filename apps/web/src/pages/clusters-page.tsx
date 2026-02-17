import { useMemo, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { CircleAlert, Cloud, Database, Plus, ServerCog } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { useOrgProjectContext } from "@/hooks/org-project-context";
import { getClusters } from "@/lib/api";
import { formatRelative, titleCase } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function statusVariant(status: string): "success" | "warning" | "destructive" | "outline" {
  if (status === "READY") {
    return "success";
  }
  if (status === "PROVISIONING" || status === "DEGRADED") {
    return "warning";
  }
  if (status === "ERROR") {
    return "destructive";
  }
  return "outline";
}

function providerIcon(provider: string) {
  if (provider === "aws") {
    return <Cloud className="h-4 w-4 text-orange-300" />;
  }
  if (provider === "azure") {
    return <Cloud className="h-4 w-4 text-sky-300" />;
  }
  return <Cloud className="h-4 w-4 text-emerald-300" />;
}

function engineIcon(engine: string) {
  if (engine === "postgres") {
    return <ServerCog className="h-4 w-4 text-blue-300" />;
  }
  if (engine === "mysql") {
    return <Database className="h-4 w-4 text-yellow-200" />;
  }
  return <Database className="h-4 w-4 text-green-300" />;
}

export function ClustersPage() {
  const navigate = useNavigate();
  const { selectedProjectId, projects, setSelectedProjectId } = useOrgProjectContext();
  const project = projects.find((item) => item.id === selectedProjectId);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const clustersQuery = useQuery({
    queryKey: ["clusters", selectedProjectId],
    queryFn: () => getClusters(selectedProjectId as string),
    enabled: Boolean(selectedProjectId)
  });

  const filteredClusters = useMemo(() => {
    const all = clustersQuery.data ?? [];
    return all.filter((cluster) => {
      if (statusFilter !== "all" && cluster.status !== statusFilter) {
        return false;
      }
      if (!search.trim()) {
        return true;
      }
      const query = search.toLowerCase();
      return (
        cluster.name.toLowerCase().includes(query) ||
        cluster.engine.includes(query) ||
        cluster.intent.includes(query) ||
        cluster.provider.includes(query)
      );
    });
  }, [clustersQuery.data, search, statusFilter]);

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Clusters</h1>
          <p className="text-sm text-muted-foreground">
            {project
              ? `Project scope: ${project.name} (${project.environment})`
              : "Select a project to view and manage clusters."}
          </p>
        </div>
        <Link to="/clusters/new">
          <Button>
            <Plus className="h-4 w-4" />
            Build cluster
          </Button>
        </Link>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Projects</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {projects.length > 0 ? (
            projects.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedProjectId(item.id)}
                className={`rounded-md border px-3 py-1.5 text-sm ${
                  item.id === selectedProjectId
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                {item.name} <span className="text-xs opacity-80">({item.environment})</span>
              </button>
            ))
          ) : (
            <span className="text-sm text-muted-foreground">No projects found in selected organization.</span>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <CardTitle>Fleet overview</CardTitle>
          <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-[260px_200px]">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by cluster, engine, intent..."
            />
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="PROVISIONING">PROVISIONING</SelectItem>
                <SelectItem value="READY">READY</SelectItem>
                <SelectItem value="DEGRADED">DEGRADED</SelectItem>
                <SelectItem value="ERROR">ERROR</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {!selectedProjectId ? (
            <div className="rounded-md border border-dashed border-border p-6 text-sm text-muted-foreground">
              Choose an organization and project context first. NimbusDB scopes every action to prevent
              accidental cross-environment operations.
            </div>
          ) : clustersQuery.isLoading ? (
            <div className="text-sm text-muted-foreground">Loading clusters...</div>
          ) : filteredClusters.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-8 text-center">
              <CircleAlert className="mx-auto mb-3 h-7 w-7 text-muted-foreground" />
              <p className="font-medium">No clusters found in this project</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Start with the Cluster Builder to define intent, topology, and access guardrails safely.
              </p>
              <Link to="/clusters/new" className="mt-4 inline-block">
                <Button>Create first cluster</Button>
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-separate border-spacing-y-2 text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Cluster</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Engine</th>
                    <th className="px-3 py-2">Provider</th>
                    <th className="px-3 py-2">Primary region</th>
                    <th className="px-3 py-2">Intent</th>
                    <th className="px-3 py-2">Last updated</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredClusters.map((cluster) => (
                    <tr
                      key={cluster.id}
                      className="cursor-pointer rounded-md bg-secondary/50 hover:bg-secondary"
                      onClick={() =>
                        navigate(
                          cluster.status === "PROVISIONING"
                            ? `/clusters/${cluster.id}/provisioning`
                            : `/clusters/${cluster.id}`
                        )
                      }
                    >
                      <td className="px-3 py-3 font-medium">{cluster.name}</td>
                      <td className="px-3 py-3">
                        <Badge variant={statusVariant(cluster.status)}>{cluster.status}</Badge>
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center gap-2">
                          {engineIcon(cluster.engine)}
                          {cluster.engine}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center gap-2">
                          {providerIcon(cluster.provider)}
                          {cluster.provider}
                        </span>
                      </td>
                      <td className="px-3 py-3">{cluster.regions[0]}</td>
                      <td className="px-3 py-3">{titleCase(cluster.intent)}</td>
                      <td className="px-3 py-3 text-muted-foreground">{formatRelative(cluster.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
