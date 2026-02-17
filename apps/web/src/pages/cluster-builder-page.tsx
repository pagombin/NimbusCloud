import { useMemo, useState } from "react";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CreateClusterInputSchema,
  UNSAFE_ALLOWLIST_CONFIRMATION,
  deriveClusterState,
  type AccessMode,
  type Engine,
  type Intent,
  type Provider,
  type SizeTier
} from "@nimbusdb/shared";
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { useOrgProjectContext } from "@/hooks/org-project-context";
import { createCluster } from "@/lib/api";
import { titleCase } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

const STEP_TITLES = ["Basics", "Placement", "Intent", "Size", "Access", "Review"] as const;
const REGIONS = ["us-east-1", "us-west-2", "eu-west-1", "eu-central-1", "ap-southeast-1"] as const;

interface BuilderState {
  name: string;
  engine: Engine;
  provider: Provider;
  primaryRegion: string;
  enableSecondaryRegion: boolean;
  secondaryRegion: string;
  intent: Intent;
  sizeTier: SizeTier;
  accessMode: AccessMode;
  ipAllowlist: string[];
  dangerouslyAllowAnyIpv4: boolean;
  confirmationText: string;
}

function defaultBuilderState(): BuilderState {
  return {
    name: "payments-primary",
    engine: "postgres",
    provider: "aws",
    primaryRegion: "us-east-1",
    enableSecondaryRegion: false,
    secondaryRegion: "us-west-2",
    intent: "high_availability",
    sizeTier: "medium",
    accessMode: "private_only",
    ipAllowlist: [],
    dangerouslyAllowAnyIpv4: false,
    confirmationText: ""
  };
}

function engineSummary(engine: Engine): string {
  if (engine === "mongodb") {
    return "Document model with replica-set quorum. Strong fit for flexible schemas and rapid iteration.";
  }
  if (engine === "postgres") {
    return "Relational engine with strong transactional guarantees and mature ecosystem.";
  }
  return "Relational engine with broad compatibility and straightforward read-replica scaling.";
}

function intentSummary(engine: Engine, intent: Intent): string {
  const prefix =
    engine === "mongodb"
      ? "Replica-set behavior:"
      : engine === "postgres"
        ? "Primary/standby behavior:"
        : "Replication behavior:";
  const consequence =
    intent === "fastest_writes"
      ? "optimize write path in primary region, accept looser cross-region acknowledgement."
      : intent === "high_availability"
        ? "balance synchronous safety and failover speed."
        : intent === "disaster_recovery"
          ? "prioritize durability and regional survivability over write latency."
          : intent === "global_reads"
            ? "route reads closer to users while keeping a single write authority."
            : "minimize cost and operational footprint for non-critical workloads.";

  return `${prefix} ${consequence}`;
}

function sizeProfile(sizeTier: SizeTier): { cpu: string; ram: string; disk: string; baseMonthlyUsd: number } {
  if (sizeTier === "small") {
    return { cpu: "2 vCPU", ram: "8 GB", disk: "100 GB SSD", baseMonthlyUsd: 89 };
  }
  if (sizeTier === "medium") {
    return { cpu: "4 vCPU", ram: "16 GB", disk: "250 GB SSD", baseMonthlyUsd: 279 };
  }
  return { cpu: "8 vCPU", ram: "32 GB", disk: "750 GB SSD", baseMonthlyUsd: 699 };
}

export function ClusterBuilderPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { selectedProjectId } = useOrgProjectContext();
  const [step, setStep] = useState(0);
  const [state, setState] = useState<BuilderState>(() => defaultBuilderState());
  const [newAllowlistEntry, setNewAllowlistEntry] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const regions = useMemo(
    () =>
      state.enableSecondaryRegion
        ? [state.primaryRegion, state.secondaryRegion].filter(
            (value, index, all) => value.length > 0 && all.indexOf(value) === index
          )
        : [state.primaryRegion],
    [state.enableSecondaryRegion, state.primaryRegion, state.secondaryRegion]
  );
  const profile = sizeProfile(state.sizeTier);
  const estimatedMonthlyCost = profile.baseMonthlyUsd * regions.length;
  const includesGlobalAllowlist = state.ipAllowlist.includes("0.0.0.0/0");

  const derivedStatePreview = useMemo(
    () =>
      deriveClusterState({
        id: "preview",
        projectId: selectedProjectId ?? "preview",
        name: state.name || "preview",
        engine: state.engine,
        provider: state.provider,
        regions,
        sizeTier: state.sizeTier,
        intent: state.intent,
        accessMode: state.accessMode,
        ipAllowlist: state.ipAllowlist,
        status: "DRAFT",
        maintenanceWindow: "Sun 02:00-03:00 UTC",
        tlsEnforced: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }),
    [
      regions,
      selectedProjectId,
      state.accessMode,
      state.engine,
      state.intent,
      state.ipAllowlist,
      state.name,
      state.provider,
      state.sizeTier
    ]
  );

  const createClusterMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProjectId) {
        throw new Error("Select a project before creating a cluster.");
      }

      const payload = {
        name: state.name.trim(),
        engine: state.engine,
        provider: state.provider,
        regions,
        sizeTier: state.sizeTier,
        intent: state.intent,
        accessMode: state.accessMode,
        ipAllowlist: state.ipAllowlist,
        dangerouslyAllowAnyIpv4: includesGlobalAllowlist ? state.dangerouslyAllowAnyIpv4 : undefined,
        confirmationText: includesGlobalAllowlist ? state.confirmationText : undefined,
        tlsEnforced: true
      };

      const parsed = CreateClusterInputSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? "Invalid cluster configuration");
      }

      return createCluster(selectedProjectId, parsed.data);
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["clusters", selectedProjectId] });
      navigate(`/clusters/${result.cluster.id}/provisioning`);
    }
  });

  const canContinue =
    (step === 0 && state.name.trim().length >= 3) ||
    (step === 1 && regions.length >= 1) ||
    step === 2 ||
    step === 3 ||
    (step === 4 &&
      (!includesGlobalAllowlist ||
        (state.dangerouslyAllowAnyIpv4 && state.confirmationText === UNSAFE_ALLOWLIST_CONFIRMATION))) ||
    step === 5;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Cluster Builder</h1>
        <p className="text-sm text-muted-foreground">
          Intent-first workflow: define outcomes first, let NimbusDB derive safe topology defaults.
        </p>
      </header>

      <Card>
        <CardContent className="pt-5">
          <ol className="grid gap-2 md:grid-cols-6">
            {STEP_TITLES.map((title, index) => (
              <li
                key={title}
                className={`rounded-md border px-3 py-2 text-center text-xs ${
                  index <= step ? "border-primary bg-primary/10 text-primary-foreground" : "border-border text-muted-foreground"
                }`}
              >
                {index + 1}. {title}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      {step === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>1. Basics</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <label className="space-y-2 text-sm">
              <span className="text-muted-foreground">Cluster name</span>
              <Input
                value={state.name}
                onChange={(event) => setState((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="orders-primary"
              />
            </label>
            <div className="grid gap-3 md:grid-cols-3">
              {(["mongodb", "postgres", "mysql"] as const).map((engine) => (
                <button
                  type="button"
                  key={engine}
                  onClick={() => setState((prev) => ({ ...prev, engine }))}
                  className={`rounded-md border p-3 text-left ${
                    state.engine === engine ? "border-primary bg-primary/10" : "border-border bg-secondary/30"
                  }`}
                >
                  <p className="font-medium capitalize">{engine}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{engineSummary(engine)}</p>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 1 ? (
        <Card>
          <CardHeader>
            <CardTitle>2. Placement</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-2 text-sm">
                <span className="text-muted-foreground">Cloud provider</span>
                <Select
                  value={state.provider}
                  onValueChange={(value) => setState((prev) => ({ ...prev, provider: value as Provider }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="aws">aws</SelectItem>
                    <SelectItem value="azure">azure</SelectItem>
                    <SelectItem value="gcp">gcp</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <label className="space-y-2 text-sm">
                <span className="text-muted-foreground">Primary region</span>
                <Select
                  value={state.primaryRegion}
                  onValueChange={(value) => setState((prev) => ({ ...prev, primaryRegion: value }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REGIONS.map((region) => (
                      <SelectItem key={region} value={region}>
                        {region}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            </div>
            <div className="rounded-md border border-border p-4">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Secondary region</p>
                  <p className="text-xs text-muted-foreground">
                    Multi-region improves failover and global read options, but adds write/replication overhead.
                  </p>
                </div>
                <Switch
                  checked={state.enableSecondaryRegion}
                  onCheckedChange={(checked) =>
                    setState((prev) => ({
                      ...prev,
                      enableSecondaryRegion: checked
                    }))
                  }
                />
              </div>
              {state.enableSecondaryRegion ? (
                <Select
                  value={state.secondaryRegion}
                  onValueChange={(value) => setState((prev) => ({ ...prev, secondaryRegion: value }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REGIONS.filter((region) => region !== state.primaryRegion).map((region) => (
                      <SelectItem key={region} value={region}>
                        {region}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card>
          <CardHeader>
            <CardTitle>3. Intent</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-3 md:grid-cols-2">
              {(
                [
                  "fastest_writes",
                  "high_availability",
                  "disaster_recovery",
                  "global_reads",
                  "lowest_cost"
                ] as const
              ).map((intent) => (
                <button
                  type="button"
                  key={intent}
                  onClick={() => setState((prev) => ({ ...prev, intent }))}
                  className={`rounded-md border p-3 text-left ${
                    state.intent === intent ? "border-primary bg-primary/10" : "border-border bg-secondary/30"
                  }`}
                >
                  <p className="font-medium">{titleCase(intent)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{intentSummary(state.engine, intent)}</p>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 3 ? (
        <Card>
          <CardHeader>
            <CardTitle>4. Size</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-3 md:grid-cols-3">
              {(["small", "medium", "large"] as const).map((sizeTier) => {
                const option = sizeProfile(sizeTier);
                return (
                  <button
                    key={sizeTier}
                    type="button"
                    onClick={() => setState((prev) => ({ ...prev, sizeTier }))}
                    className={`rounded-md border p-4 text-left ${
                      state.sizeTier === sizeTier ? "border-primary bg-primary/10" : "border-border bg-secondary/30"
                    }`}
                  >
                    <p className="font-medium capitalize">{sizeTier}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {option.cpu} • {option.ram} • {option.disk}
                    </p>
                    <p className="mt-2 text-sm text-foreground">${option.baseMonthlyUsd}/month per region</p>
                  </button>
                );
              })}
            </div>
            <div className="rounded-md border border-border bg-secondary/20 p-3 text-sm">
              <p className="font-medium">Estimated monthly cost: ${estimatedMonthlyCost}</p>
              <p className="mt-1 text-muted-foreground">
                Includes compute and storage baseline only. Backup and egress costs are shown during billing
                integration in later iterations.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 4 ? (
        <Card>
          <CardHeader>
            <CardTitle>5. Access</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-md border border-border p-4">
              <div className="mb-3 flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium">Access mode</p>
                  <p className="text-xs text-muted-foreground">
                    Private-only is default and recommended for production.
                  </p>
                </div>
                <Switch
                  checked={state.accessMode === "public_guarded"}
                  onCheckedChange={(checked) =>
                    setState((prev) => ({ ...prev, accessMode: checked ? "public_guarded" : "private_only" }))
                  }
                />
              </div>
              <Badge variant={state.accessMode === "private_only" ? "success" : "warning"}>
                {state.accessMode === "private_only" ? "private_only (safe default)" : "public_guarded"}
              </Badge>
            </div>

            <div className="rounded-md border border-border p-4">
              <p className="mb-2 text-sm font-medium">IP allowlist</p>
              <div className="flex flex-wrap gap-2">
                <Input
                  value={newAllowlistEntry}
                  onChange={(event) => setNewAllowlistEntry(event.target.value)}
                  placeholder="10.24.0.0/16"
                  className="max-w-[260px]"
                />
                <Button
                  variant="outline"
                  onClick={() => {
                    const trimmed = newAllowlistEntry.trim();
                    if (!trimmed) {
                      return;
                    }
                    setState((prev) => ({
                      ...prev,
                      ipAllowlist: prev.ipAllowlist.includes(trimmed)
                        ? prev.ipAllowlist
                        : [...prev.ipAllowlist, trimmed]
                    }));
                    setNewAllowlistEntry("");
                  }}
                >
                  Add CIDR
                </Button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {state.ipAllowlist.length === 0 ? (
                  <span className="text-xs text-muted-foreground">No public CIDR ranges configured.</span>
                ) : (
                  state.ipAllowlist.map((cidr) => (
                    <button
                      key={cidr}
                      type="button"
                      onClick={() =>
                        setState((prev) => ({
                          ...prev,
                          ipAllowlist: prev.ipAllowlist.filter((item) => item !== cidr)
                        }))
                      }
                      className="rounded-full border border-border px-3 py-1 text-xs hover:bg-muted"
                    >
                      {cidr} ×
                    </button>
                  ))
                )}
              </div>
            </div>

            {includesGlobalAllowlist ? (
              <div className="space-y-3 rounded-md border border-red-500/50 bg-red-600/10 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-red-200">
                  <ShieldAlert className="h-4 w-4" />
                  High risk configuration detected: 0.0.0.0/0
                </p>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={state.dangerouslyAllowAnyIpv4}
                    onChange={(event) =>
                      setState((prev) => ({ ...prev, dangerouslyAllowAnyIpv4: event.target.checked }))
                    }
                  />
                  I acknowledge this may expose the database to the public internet.
                </label>
                <Textarea
                  value={state.confirmationText}
                  onChange={(event) => setState((prev) => ({ ...prev, confirmationText: event.target.value }))}
                  placeholder={`Type "${UNSAFE_ALLOWLIST_CONFIRMATION}"`}
                />
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {step === 5 ? (
        <Card>
          <CardHeader>
            <CardTitle>6. Review</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-md border border-border p-3">
                <p className="font-medium">Cluster summary</p>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  <li>Name: {state.name}</li>
                  <li>Engine: {state.engine}</li>
                  <li>Provider: {state.provider}</li>
                  <li>Regions: {regions.join(", ")}</li>
                  <li>Intent: {titleCase(state.intent)}</li>
                  <li>Access: {state.accessMode}</li>
                </ul>
              </div>
              <div className="rounded-md border border-border p-3">
                <p className="font-medium">Derived reliability posture</p>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  <li>RPO: {derivedStatePreview.rpo}</li>
                  <li>RTO: {derivedStatePreview.rto}</li>
                  <li>Primary region: {derivedStatePreview.primaryRegion}</li>
                  <li>Quorum: {derivedStatePreview.quorumModel}</li>
                </ul>
              </div>
            </div>
            {derivedStatePreview.warnings.length > 0 ? (
              <div className="rounded-md border border-yellow-500/40 bg-yellow-600/10 p-3 text-yellow-100">
                <p className="font-medium">Warnings</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {derivedStatePreview.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="rounded-md border border-green-500/40 bg-green-600/10 p-3 text-green-100">
                <p className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4" />
                  No immediate safety warnings for selected configuration.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {errorMessage ? (
        <div className="rounded-md border border-red-500/40 bg-red-600/10 p-3 text-sm text-red-100">
          {errorMessage}
        </div>
      ) : null}

      <footer className="flex items-center justify-between">
        <Button
          variant="outline"
          onClick={() => setStep((prev) => Math.max(0, prev - 1))}
          disabled={step === 0 || createClusterMutation.isPending}
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>

        {step < STEP_TITLES.length - 1 ? (
          <Button
            onClick={() => {
              setErrorMessage(null);
              if (!canContinue) {
                setErrorMessage("Complete required fields before continuing.");
                return;
              }
              setStep((prev) => Math.min(STEP_TITLES.length - 1, prev + 1));
            }}
          >
            Continue
            <ArrowRight className="h-4 w-4" />
          </Button>
        ) : (
          <Button
            onClick={async () => {
              try {
                setErrorMessage(null);
                await createClusterMutation.mutateAsync();
              } catch (error) {
                setErrorMessage((error as Error).message);
              }
            }}
            disabled={createClusterMutation.isPending || !selectedProjectId}
          >
            {createClusterMutation.isPending ? "Creating..." : "Create cluster"}
          </Button>
        )}
      </footer>
    </div>
  );
}
