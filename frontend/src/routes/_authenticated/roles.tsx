import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, ShieldCheck, ShieldOff } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { ROLE_LABELS, useAuth, type AppRole } from "@/lib/auth-context";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/roles")({
  head: () => ({
    meta: [
      { title: "Roles & Permissions — Synexus RMS" },
      {
        name: "description",
        content:
          "Inspect every restaurant role and the exact permission codes it grants across procurement, inventory, POS, kitchen and finance.",
      },
      { property: "og:title", content: "Roles & Permissions — Synexus RMS" },
      {
        property: "og:description",
        content: "Every role and the permission codes it grants.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RolesPage,
});

const ROLE_ORDER = Object.keys(ROLE_LABELS) as AppRole[];

function RolesPage() {
  const { can, roles: myRoles } = useAuth();
  const [search, setSearch] = useState("");
  const [activeRole, setActiveRole] = useState<AppRole>(myRoles[0] ?? "OWNER");

  const matrixQuery = useQuery({
    queryKey: ["role-permissions"],
    queryFn: async () => {
      const [{ data: rolePermissions, error: rpError }, { data: permissions, error: pError }] =
        await Promise.all([
          supabase.from("role_permissions").select("role, permission_code"),
          supabase.from("permissions").select("code, module, label"),
        ]);
      if (rpError) throw rpError;
      if (pError) throw pError;

      const meta = new Map(
        (permissions ?? []).map((permission) => [permission.code, permission]),
      );
      const byRole = new Map<AppRole, { code: string; module: string; label: string | null }[]>();
      for (const row of rolePermissions ?? []) {
        const info = meta.get(row.permission_code);
        const list = byRole.get(row.role as AppRole) ?? [];
        list.push({
          code: row.permission_code,
          module: info?.module ?? "other",
          label: info?.label ?? null,
        });
        byRole.set(row.role as AppRole, list);
      }
      return { byRole, total: permissions?.length ?? 0 };
    },
    enabled: can("role.view"),
  });


  const grouped = useMemo(() => {
    const list = matrixQuery.data?.byRole.get(activeRole) ?? [];
    const term = search.trim().toLowerCase();
    const filtered = term
      ? list.filter(
          (item) =>
            item.code.toLowerCase().includes(term) ||
            item.module.toLowerCase().includes(term),
        )
      : list;

    const modules = new Map<string, typeof filtered>();
    for (const item of filtered) {
      const bucket = modules.get(item.module) ?? [];
      bucket.push(item);
      modules.set(item.module, bucket);
    }
    return [...modules.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [matrixQuery.data, activeRole, search]);

  if (!can("role.view")) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view roles"
        body="Your roles don't include the role.view permission."
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={ShieldCheck}
        title="Roles & permissions"
        subtitle={`Permission codes are enforced in the database, not just the interface. ${
          matrixQuery.data ? `${matrixQuery.data.total} codes defined.` : ""
        }`}
      />

      <Tabs value={activeRole} onValueChange={(value) => setActiveRole(value as AppRole)}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-secondary/60 p-1">
          {ROLE_ORDER.map((role) => (
            <TabsTrigger key={role} value={role} className="text-xs">
              {ROLE_LABELS[role]}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value={activeRole} className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {matrixQuery.data?.byRole.get(activeRole)?.length ?? 0} permissions granted to{" "}
              <span className="font-medium text-foreground">{ROLE_LABELS[activeRole]}</span>
            </p>
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filter permissions"
              className="max-w-xs"
              maxLength={80}
              aria-label="Filter permissions"
            />
          </div>

          {matrixQuery.isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-32 w-full rounded-xl" />
              ))}
            </div>
          ) : grouped.length === 0 ? (
            <EmptyState
              icon={KeyRound}
              title="No permissions match"
              body="This role either grants nothing yet, or your filter is too narrow."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {grouped.map(([module, items]) => (
                <section key={module} className="surface-card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold capitalize">
                      {module.replaceAll("_", " ")}
                    </h2>
                    <Badge variant="outline" className="text-muted-foreground">
                      {items.length}
                    </Badge>
                  </div>
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {items.map((item) => (
                      <li key={item.code}>
                        <span
                          title={item.label ?? item.code}
                          className="inline-flex rounded-md bg-secondary px-2 py-1 font-mono text-[11px] text-secondary-foreground"
                        >
                          {item.code}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
