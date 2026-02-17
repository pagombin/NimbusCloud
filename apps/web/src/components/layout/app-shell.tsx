import { useMemo, useState } from "react";

import { Building2, DatabaseZap, Plus } from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";

import { useOrgProjectContext } from "@/hooks/org-project-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const navigation = [
  {
    to: "/clusters",
    label: "Clusters"
  },
  {
    to: "/clusters/new",
    label: "Builder"
  }
];

export function AppShell() {
  const {
    orgs,
    projects,
    selectedOrgId,
    selectedProjectId,
    setSelectedOrgId,
    setSelectedProjectId,
    createProjectInOrg
  } = useOrgProjectContext();

  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectEnvironment, setNewProjectEnvironment] = useState<"dev" | "staging" | "prod">("dev");
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-lg font-semibold">
              <DatabaseZap className="h-5 w-5 text-primary" />
              NimbusDB
            </div>
            <nav className="flex items-center gap-1 rounded-md bg-secondary p-1">
              {navigation.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      "rounded-sm px-3 py-1.5 text-sm text-muted-foreground",
                      isActive && "bg-background text-foreground"
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="w-[220px]">
              <Select value={selectedOrgId ?? ""} onValueChange={(value) => setSelectedOrgId(value)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select org" />
                </SelectTrigger>
                <SelectContent>
                  {orgs.map((org) => (
                    <SelectItem key={org.id} value={org.id}>
                      {org.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-[280px]">
              <Select
                value={selectedProjectId ?? ""}
                onValueChange={(value) => setSelectedProjectId(value)}
                disabled={projects.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select project" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((project) => (
                    <SelectItem key={project.id} value={project.id}>
                      {project.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {selectedProject ? (
              <Badge variant="outline" className="capitalize">
                {selectedProject.environment}
              </Badge>
            ) : null}

            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button variant="secondary" size="sm">
                  <Plus className="h-4 w-4" />
                  Create project
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>New project</DialogTitle>
                  <DialogDescription>
                    Projects provide deployment context (dev/staging/prod) and scope cluster access.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <label className="space-y-1 text-sm">
                    <span className="text-muted-foreground">Project name</span>
                    <Input
                      value={newProjectName}
                      onChange={(event) => setNewProjectName(event.target.value)}
                      placeholder="Payments API"
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="text-muted-foreground">Environment</span>
                    <Select
                      value={newProjectEnvironment}
                      onValueChange={(value) =>
                        setNewProjectEnvironment(value as "dev" | "staging" | "prod")
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="dev">dev</SelectItem>
                        <SelectItem value="staging">staging</SelectItem>
                        <SelectItem value="prod">prod</SelectItem>
                      </SelectContent>
                    </Select>
                  </label>
                </div>
                <div className="mt-6 flex justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setOpen(false);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={async () => {
                      if (!newProjectName.trim()) {
                        return;
                      }
                      await createProjectInOrg({
                        name: newProjectName.trim(),
                        environment: newProjectEnvironment
                      });
                      setNewProjectName("");
                      setNewProjectEnvironment("dev");
                      setOpen(false);
                    }}
                    disabled={!selectedOrgId || newProjectName.trim().length < 2}
                  >
                    <Building2 className="h-4 w-4" />
                    Create project
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] px-6 py-6">
        <Outlet />
      </main>
    </div>
  );
}
