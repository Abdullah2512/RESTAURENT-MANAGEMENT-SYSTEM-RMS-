import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  body?: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon: Icon, title, body, action }: EmptyStateProps) {
  return (
    <div className="surface-card flex flex-col items-center gap-3 border-dashed px-6 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </span>
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {body && (
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{body}</p>
      )}
      {action}
    </div>
  );
}
