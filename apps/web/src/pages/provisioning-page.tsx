import { useEffect, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, CircleDashed, CircleX, Cpu, LoaderCircle } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";

import { getCluster, getClusterProvisioning } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

function stepStatusIcon(status: string) {
  if (status === "SUCCEEDED") {
    return <CheckCircle2 className="h-4 w-4 text-green-300" />;
  }
  if (status === "FAILED") {
    return <CircleX className="h-4 w-4 text-red-300" />;
  }
  if (status === "RUNNING") {
    return <LoaderCircle className="h-4 w-4 animate-spin text-blue-300" />;
  }
  return <CircleDashed className="h-4 w-4 text-muted-foreground" />;
}

function stepStatusBadge(status: string): "success" | "warning" | "destructive" | "outline" {
  if (status === "SUCCEEDED") {
    return "success";
  }
  if (status === "RUNNING" || status === "PENDING") {
    return "warning";
  }
  if (status === "FAILED") {
    return "destructive";
  }
  return "outline";
}

export function ProvisioningPage() {
  const { clusterId } = useParams<{ clusterId: string }>();
  const navigate = useNavigate();
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  const clusterQuery = useQuery({
    queryKey: ["cluster", clusterId],
    queryFn: () => getCluster(clusterId as string),
    enabled: Boolean(clusterId),
    refetchInterval: 3000
  });

  const provisioningQuery = useQuery({
    queryKey: ["provisioning", clusterId],
    queryFn: () => getClusterProvisioning(clusterId as string),
    enabled: Boolean(clusterId),
    refetchInterval: 2500
  });

  useEffect(() => {
    if (!clusterId || provisioningQuery.data?.clusterStatus !== "READY") {
      return;
    }
    const timeout = setTimeout(() => {
      navigate(`/clusters/${clusterId}`);
    }, 1200);
    return () => clearTimeout(timeout);
  }, [clusterId, navigate, provisioningQuery.data?.clusterStatus]);

  const status = provisioningQuery.data?.clusterStatus;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Provisioning cluster</h1>
          <p className="text-sm text-muted-foreground">
            {clusterQuery.data
              ? `${clusterQuery.data.cluster.name} (${clusterQuery.data.cluster.engine})`
              : "Preparing control-plane progress view..."}
          </p>
        </div>
        <Badge
          variant={
            status === "READY"
              ? "success"
              : status === "ERROR"
                ? "destructive"
                : status === "PROVISIONING"
                  ? "warning"
                  : "outline"
          }
        >
          {status ?? "loading"}
        </Badge>
      </header>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Provisioning timeline</CardTitle>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Show technical details
            <Switch checked={showTechnicalDetails} onCheckedChange={setShowTechnicalDetails} />
          </label>
        </CardHeader>
        <CardContent>
          {provisioningQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading provisioning state...</p>
          ) : provisioningQuery.data ? (
            <Accordion type="single" collapsible className="w-full">
              {provisioningQuery.data.steps.map((step) => (
                <AccordionItem key={step.id} value={step.id} className="border-b border-border">
                  <AccordionTrigger>
                    <span className="flex items-center gap-2">
                      {stepStatusIcon(step.status)}
                      {step.label}
                    </span>
                    <span className="ml-auto mr-2">
                      <Badge variant={stepStatusBadge(step.status)}>{step.status}</Badge>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent>
                    <p className="text-sm text-muted-foreground">{step.friendlyExplanation}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Started: {step.startedAt ? formatDateTime(step.startedAt) : "not started"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Completed: {step.completedAt ? formatDateTime(step.completedAt) : "in progress"}
                    </p>
                    {step.errorMessage ? (
                      <div className="mt-3 rounded-md border border-red-500/40 bg-red-600/10 p-2 text-sm text-red-200">
                        {step.errorMessage}
                      </div>
                    ) : null}
                    {showTechnicalDetails ? (
                      <div className="mt-3 rounded-md border border-border bg-secondary/20 p-3">
                        <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                          Technical details
                        </p>
                        <ul className="space-y-1 text-xs text-muted-foreground">
                          {step.technicalDetails.map((detail) => (
                            <li key={detail} className="flex items-start gap-2">
                              <Cpu className="mt-0.5 h-3.5 w-3.5" />
                              {detail}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          ) : (
            <p className="text-sm text-muted-foreground">No provisioning details available.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
