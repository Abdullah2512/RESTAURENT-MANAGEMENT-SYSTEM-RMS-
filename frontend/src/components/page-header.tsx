import type { LucideIcon } from "lucide-react";

interface PageHeaderProps {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export function PageHeader({ icon: Icon, title, subtitle, action }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-4 animate-rise sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3 sm:gap-3.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary sm:size-11">
          <Icon className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-xl font-extrabold sm:text-3xl">{title}</h1>
          {subtitle && (
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">{action}</div>}
    </header>

  );
}
