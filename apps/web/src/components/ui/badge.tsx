import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface BadgeProps {
  children: ReactNode;
  className?: string;
  variant?: "default" | "success" | "warning" | "destructive" | "outline";
}

export function Badge({ children, className, variant = "default" }: BadgeProps) {
  const styles =
    variant === "success"
      ? "bg-success/20 text-green-300 border border-green-600/50"
      : variant === "warning"
        ? "bg-warning/15 text-yellow-300 border border-yellow-500/40"
        : variant === "destructive"
          ? "bg-destructive/15 text-red-300 border border-red-600/40"
          : variant === "outline"
            ? "bg-transparent border border-border text-foreground"
            : "bg-primary/15 text-blue-200 border border-blue-600/40";

  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold", styles, className)}>
      {children}
    </span>
  );
}
