import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { ArrowLeft, Clock3, ShieldOff } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { MODULE_DETAILS, NAV_GROUPS } from "@/lib/navigation";
import { useAuth } from "@/lib/auth-context";

/** Modules that graduated from the placeholder screen to a real route. */
const SHIPPED_MODULES: Record<string, string> = {
  ledger: "/ledger",
};

export const Route = createFileRoute("/_authenticated/modules/$module")({
  loader: ({ params }) => {
    const shipped = SHIPPED_MODULES[params.module];
    if (shipped) throw redirect({ to: shipped });
    const details = MODULE_DETAILS[params.module];
    if (!details) throw notFound();
    return { details };
  },
  head: ({ loaderData }) => {
    const title = loaderData?.details.title ?? "Module";
    return {
      meta: [
        { title: `${title} — Synexus RMS` },
        {
          name: "description",
          content: loaderData?.details.blurb ?? "Synexus RMS module.",
        },
        { property: "og:title", content: `${title} — Synexus RMS` },
        {
          property: "og:description",
          content: loaderData?.details.blurb ?? "Synexus RMS module.",
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: ModulePage,
  notFoundComponent: () => (
    <EmptyState
      icon={ShieldOff}
      title="Unknown module"
      body="That module isn't part of the Synexus module map."
    />
  ),
  errorComponent: ({ error }) => (
    <EmptyState icon={ShieldOff} title="This module didn't load" body={error.message} />
  ),
});

function ModulePage() {
  const { module } = Route.useParams();
  const { details } = Route.useLoaderData();
  const { can } = useAuth();

  const navItem = NAV_GROUPS.flatMap((group) => group.items).find(
    (item) => item.module === module,
  );

  if (navItem && !can(navItem.permission)) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't access this module"
        body={`Your roles don't include the ${navItem.permission} permission.`}
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="surface-card border-dashed p-8 text-center animate-rise">
        <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-primary/12 text-primary">
          <Clock3 className="size-5" />
        </span>
        <Badge variant="outline" className="mt-5 text-muted-foreground">
          Scheduled for {details.phase}
        </Badge>
        <h1 className="mt-4 font-display text-2xl font-extrabold">{details.title}</h1>
        <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">
          {details.blurb}
        </p>
        <p className="mt-5 text-xs text-muted-foreground/80">
          Nothing is faked here: this screen exists so the module map stays honest until
          the real data layer for it ships.
        </p>
        <Button asChild variant="outline" className="mt-7">
          <Link to="/dashboard">
            <ArrowLeft className="size-4" />
            Back to dashboard
          </Link>
        </Button>
      </div>
    </div>
  );
}
