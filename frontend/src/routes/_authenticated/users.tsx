import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search, ShieldOff, UserCog, Users as UsersIcon } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { ROLE_LABELS, useAuth, type AppRole } from "@/lib/auth-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/users")({
  head: () => ({
    meta: [
      { title: "Users — Synexus RMS" },
      {
        name: "description",
        content: "Manage restaurant staff accounts, their branches and their operational roles.",
      },
      { property: "og:title", content: "Users — Synexus RMS" },
      { property: "og:description", content: "Manage staff accounts and role assignments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: UsersPage,
});

const ALL_ROLES = Object.keys(ROLE_LABELS) as AppRole[];

interface StaffRow {
  id: string;
  full_name: string;
  email: string | null;
  is_active: boolean;
  default_branch_id: string | null;
  created_at: string;
  roles: AppRole[];
}

function UsersPage() {
  const { can, isAdmin, user, branches } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [pendingRole, setPendingRole] = useState<Record<string, AppRole | undefined>>({});

  const staffQuery = useQuery({
    queryKey: ["staff"],
    queryFn: async (): Promise<StaffRow[]> => {
      const [{ data: profiles, error: profileError }, { data: userRoles, error: roleError }] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("id, full_name, email, is_active, default_branch_id, created_at")
            .order("created_at", { ascending: true }),
          supabase.from("user_roles").select("user_id, role"),
        ]);

      if (profileError) throw profileError;
      if (roleError) throw roleError;

      const roleMap = new Map<string, AppRole[]>();
      for (const row of userRoles ?? []) {
        const list = roleMap.get(row.user_id) ?? [];
        list.push(row.role as AppRole);
        roleMap.set(row.user_id, list);
      }

      return (profiles ?? []).map((profile) => ({
        ...profile,
        roles: roleMap.get(profile.id) ?? [],
      }));
    },
    enabled: can("user.view"),
  });

  const grantRole = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: AppRole }) => {
      const { error } = await supabase
        .from("user_roles")
        .insert({ user_id: userId, role, granted_by: user?.id ?? null });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Role granted");
      void queryClient.invalidateQueries({ queryKey: ["staff"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const revokeRole = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: AppRole }) => {
      const { error } = await supabase
        .from("user_roles")
        .delete()
        .eq("user_id", userId)
        .eq("role", role);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Role revoked");
      void queryClient.invalidateQueries({ queryKey: ["staff"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const branchName = useMemo(
    () => new Map(branches.map((branch) => [branch.id, branch.name])),
    [branches],
  );

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = staffQuery.data ?? [];
    if (!term) return list;
    return list.filter(
      (row) =>
        row.full_name.toLowerCase().includes(term) ||
        (row.email ?? "").toLowerCase().includes(term),
    );
  }, [staffQuery.data, search]);

  if (!can("user.view")) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view users"
        body="Your roles don't include the user.view permission."
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={UsersIcon}
        title="Users"
        subtitle="Staff accounts in this company, with the roles that decide what each person can reach."
      />

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name or email"
          className="pl-9"
          maxLength={120}
          aria-label="Search users"
        />
      </div>

      {staffQuery.isLoading ? (
        <div className="surface-card space-y-3 p-5">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : staffQuery.isError ? (
        <EmptyState
          icon={ShieldOff}
          title="Couldn't load users"
          body={(staffQuery.error as Error).message}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title={search ? "No matching users" : "No staff yet"}
          body={
            search
              ? "Try a different name or email."
              : "Staff appear here once they create an account."
          }
        />
      ) : (
        <div className="surface-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Branch</TableHead>
                <TableHead>Roles</TableHead>
                {isAdmin && <TableHead className="w-[220px]">Grant role</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const available = ALL_ROLES.filter((role) => !row.roles.includes(role));
                return (
                  <TableRow key={row.id}>
                    <TableCell>
                      <p className="font-medium">{row.full_name || "Unnamed"}</p>
                      <p className="text-xs text-muted-foreground">{row.email}</p>
                      {!row.is_active && (
                        <Badge variant="outline" className="mt-1 text-muted-foreground">
                          Inactive
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                      {row.default_branch_id
                        ? branchName.get(row.default_branch_id) ?? "—"
                        : "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        {row.roles.length === 0 ? (
                          <span className="text-xs text-muted-foreground">None</span>
                        ) : (
                          row.roles.map((role) => (
                            <Badge
                              key={role}
                              variant="secondary"
                              className="gap-1 font-medium"
                            >
                              {ROLE_LABELS[role]}
                              {isAdmin && (
                                <button
                                  type="button"
                                  aria-label={`Revoke ${ROLE_LABELS[role]}`}
                                  className="text-muted-foreground transition-colors hover:text-destructive"
                                  onClick={() =>
                                    revokeRole.mutate({ userId: row.id, role })
                                  }
                                >
                                  ×
                                </button>
                              )}
                            </Badge>
                          ))
                        )}
                      </div>
                    </TableCell>
                    {isAdmin && (
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Select
                            value={pendingRole[row.id] ?? ""}
                            onValueChange={(value) =>
                              setPendingRole((previous) => ({
                                ...previous,
                                [row.id]: value as AppRole,
                              }))
                            }
                            disabled={available.length === 0}
                          >
                            <SelectTrigger className="h-9" aria-label="Select role">
                              <SelectValue placeholder="Select role" />
                            </SelectTrigger>
                            <SelectContent>
                              {available.map((role) => (
                                <SelectItem key={role} value={role}>
                                  {ROLE_LABELS[role]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!pendingRole[row.id] || grantRole.isPending}
                            onClick={() => {
                              const role = pendingRole[row.id];
                              if (!role) return;
                              grantRole.mutate({ userId: row.id, role });
                              setPendingRole((previous) => ({
                                ...previous,
                                [row.id]: undefined,
                              }));
                            }}
                          >
                            {grantRole.isPending ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : (
                              <UserCog className="size-4" />
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
