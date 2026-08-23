import type { LucideIcon } from "lucide-react";
import { Clock3 } from "lucide-react";

import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

interface StatCardProps {
  label: string;
  value?: string | number;
  hint?: string;
  icon: LucideIcon;
  /** When set, the metric has no data source yet and says so instead of inventing a number. */
  pendingPhase?: string;
  loading?: boolean;
  tone?: "default" | "primary" | "success" | "warning";
  className?: string;
}

const TONE_RING: Record<NonNullable<StatCardProps["tone"]>, string> = {
  default: "bg-secondary text-secondary-foreground",
  primary: "bg-primary/12 text-primary",
  success: "bg-success/15 text-success",
  warning: "bg-warning/18 text-warning",
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  pendingPhase,
  loading,
  tone = "default",
  className,
}: StatCardProps) {
  const pending = Boolean(pendingPhase);

  return (
    <div
      className={cn(
        "surface-card group relative overflow-hidden p-5 transition-all duration-300",
        !pending && "hover:-translate-y-0.5 hover:shadow-raised",
        pending && "border-dashed",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-lg",
            pending ? "bg-muted text-muted-foreground" : TONE_RING[tone],
          )}
        >
          <Icon className="size-4" />
        </span>
      </div>

      {loading ? (
        <Skeleton className="mt-4 h-8 w-24" />
      ) : pending ? (
        <div className="mt-4">
          <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <Clock3 className="size-3.5" />
            Not yet available
          </p>
          <p className="mt-1 text-xs text-muted-foreground/80">
            Wired up in {pendingPhase}
          </p>
        </div>
      ) : (
        <>
          <p className="stat-tabular mt-3 font-display text-3xl font-bold">{value}</p>
          {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </>
      )}
    </div>
  );
}
