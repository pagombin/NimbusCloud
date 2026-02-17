import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren
} from "react";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type Org, type Project } from "@nimbusdb/shared";

import { createProject, getOrgs, getProjects } from "@/lib/api";

const ORG_STORAGE_KEY = "nimbusdb:selectedOrg";
const PROJECT_STORAGE_KEY = "nimbusdb:selectedProject";

interface OrgProjectContextValue {
  orgs: Org[];
  projects: Project[];
  selectedOrgId: string | null;
  selectedProjectId: string | null;
  setSelectedOrgId: (orgId: string) => void;
  setSelectedProjectId: (projectId: string) => void;
  createProjectInOrg: (input: { name: string; environment: "dev" | "staging" | "prod" }) => Promise<void>;
  loading: boolean;
}

const OrgProjectContext = createContext<OrgProjectContextValue | null>(null);

function safeReadLocalStorage(key: string): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.localStorage.getItem(key);
}

export function OrgProjectProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(() =>
    safeReadLocalStorage(ORG_STORAGE_KEY)
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() =>
    safeReadLocalStorage(PROJECT_STORAGE_KEY)
  );

  const orgsQuery = useQuery({
    queryKey: ["orgs"],
    queryFn: getOrgs
  });

  const projectsQuery = useQuery({
    queryKey: ["projects", selectedOrgId],
    queryFn: () => getProjects(selectedOrgId as string),
    enabled: Boolean(selectedOrgId)
  });

  const createProjectMutation = useMutation({
    mutationFn: ({ name, environment }: { name: string; environment: "dev" | "staging" | "prod" }) =>
      createProject({
        orgId: selectedOrgId as string,
        name,
        environment
      }),
    onSuccess: async (project) => {
      await queryClient.invalidateQueries({ queryKey: ["projects", selectedOrgId] });
      setSelectedProjectId(project.id);
    }
  });

  useEffect(() => {
    const firstOrgId = orgsQuery.data?.[0]?.id ?? null;
    if (!selectedOrgId && firstOrgId) {
      setSelectedOrgId(firstOrgId);
    }
  }, [orgsQuery.data, selectedOrgId]);

  useEffect(() => {
    if (!selectedOrgId) {
      return;
    }
    window.localStorage.setItem(ORG_STORAGE_KEY, selectedOrgId);
  }, [selectedOrgId]);

  useEffect(() => {
    if (!selectedProjectId) {
      return;
    }
    window.localStorage.setItem(PROJECT_STORAGE_KEY, selectedProjectId);
  }, [selectedProjectId]);

  useEffect(() => {
    const availableProjectIds = new Set((projectsQuery.data ?? []).map((project) => project.id));
    if (selectedProjectId && availableProjectIds.has(selectedProjectId)) {
      return;
    }
    const firstProject = projectsQuery.data?.[0];
    if (firstProject) {
      setSelectedProjectId(firstProject.id);
    } else {
      setSelectedProjectId(null);
    }
  }, [projectsQuery.data, selectedProjectId]);

  const value = useMemo<OrgProjectContextValue>(
    () => ({
      orgs: orgsQuery.data ?? [],
      projects: projectsQuery.data ?? [],
      selectedOrgId,
      selectedProjectId,
      setSelectedOrgId: (orgId: string) => {
        setSelectedOrgId(orgId);
        setSelectedProjectId(null);
      },
      setSelectedProjectId: (projectId: string) => setSelectedProjectId(projectId),
      createProjectInOrg: async (input: {
        name: string;
        environment: "dev" | "staging" | "prod";
      }) => {
        if (!selectedOrgId) {
          return;
        }
        await createProjectMutation.mutateAsync({
          name: input.name,
          environment: input.environment
        });
      },
      loading: orgsQuery.isLoading || projectsQuery.isLoading || createProjectMutation.isPending
    }),
    [
      createProjectMutation,
      orgsQuery.data,
      orgsQuery.isLoading,
      projectsQuery.data,
      projectsQuery.isLoading,
      selectedOrgId,
      selectedProjectId
    ]
  );

  return <OrgProjectContext.Provider value={value}>{children}</OrgProjectContext.Provider>;
}

export function useOrgProjectContext(): OrgProjectContextValue {
  const context = useContext(OrgProjectContext);
  if (!context) {
    throw new Error("useOrgProjectContext must be used inside OrgProjectProvider.");
  }
  return context;
}

export function environmentBadgeColor(environment: Project["environment"]): string {
  if (environment === "prod") {
    return "bg-red-500/15 text-red-200 border border-red-500/35";
  }
  if (environment === "staging") {
    return "bg-yellow-500/15 text-yellow-200 border border-yellow-500/30";
  }
  return "bg-sky-500/15 text-sky-200 border border-sky-500/35";
}
