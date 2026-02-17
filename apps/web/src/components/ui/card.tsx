import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

interface CardProps extends HTMLAttributes<HTMLDivElement> {}

export function Card({ className, ...props }: CardProps) {
  return <div className={cn("rounded-lg border border-border bg-secondary/40", className)} {...props} />;
}

interface CardSectionProps extends HTMLAttributes<HTMLDivElement> {}

export function CardHeader({ className, ...props }: CardSectionProps) {
  return <div className={cn("border-b border-border px-5 py-4", className)} {...props} />;
}

export function CardTitle({ className, ...props }: CardSectionProps) {
  return <h3 className={cn("text-sm font-semibold tracking-wide", className)} {...props} />;
}

export function CardContent({ className, ...props }: CardSectionProps) {
  return <div className={cn("px-5 py-4", className)} {...props} />;
}
