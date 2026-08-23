import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, ShieldOff, Table2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import {
  TABLE_STATUS_LABELS,
  posTone,
  type DiningTable,
  type TableStatus,
} from "@/lib/pos";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/tables")({
  head: () => ({
    meta: [
      { title: "Floor Plan — Synexus RMS" },
      {
        name: "description",
        content:
          "Live table status across every dining area: free, seated, billed, cleaning and reserved, updated in realtime.",
      },
      { property: "og:title", content: "Floor Plan — Synexus RMS" },
      { property: "og:description", content: "Live table status across every dining area." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TablesPage,
});

const TABLE_STATUSES: TableStatus[] = ["FREE", "SEATED", "BILLED", "CLEANING", "RESERVED"];

function TablesPage() {
  const { can, isAdmin, company, profile, branches } = useAuth();
  const queryClient = useQueryClient();

  const canView = isAdmin || can("table.view");
  const canManage = isAdmin || can("table.create");
  const canSetStatus = isAdmin || can("table.status");
  const branchId = profile?.default_branch_id ?? branches[0]?.id ?? null;

  const tablesQuery = useQuery({
    queryKey: ["dining-tables"],
    queryFn: async (): Promise<DiningTable[]> => {
      const { data, error } = await supabase
        .from("dining_tables")
        .select("*")
        .order("area")
        .order("code");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const createTable = useMutation({
    mutationFn: async (input: { area: string; code: string; seats: number }) => {
      if (!company?.id) throw new Error("No company context");
      if (!branchId) throw new Error("No branch assigned to your profile");
      const { error } = await supabase.from("dining_tables").insert({
        company_id: company.id,
        branch_id: branchId,
        area: input.area,
        code: input.code,
        seats: input.seats,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Table added");
      void queryClient.invalidateQueries({ queryKey: ["dining-tables"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const setStatus = useMutation({
    mutationFn: async (input: { id: string; status: TableStatus }) => {
      const { error } = await supabase
        .from("dining_tables")
        .update({ status: input.status })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["dining-tables"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view the floor plan"
        body="Your roles don't include the table.view permission."
      />
    );
  }

  const tables = tablesQuery.data ?? [];
  const areas = [...new Set(tables.map((table) => table.area))];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={Table2}
        title="Floor Plan"
        subtitle="Table status updates the moment an order is opened or settled."
        action={
          canManage ? (
            <TableDialog
              pending={createTable.isPending}
              onSubmit={(payload) => createTable.mutate(payload)}
            />
          ) : undefined
        }
      />

      {tablesQuery.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : tables.length === 0 ? (
        <EmptyState
          icon={Table2}
          title="No tables yet"
          body="Add tables so dine-in orders can be attached to a seat."
        />
      ) : (
        areas.map((area) => (
          <section key={area} className="space-y-3">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              {area}
            </h2>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {tables
                .filter((table) => table.area === area)
                .map((table) => (
                  <div key={table.id} className="surface-card space-y-3 p-4">
                    <div className="flex items-baseline justify-between">
                      <p className="font-display text-lg font-semibold">{table.code}</p>
                      <span
                        className={cn(
                          "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                          posTone(table.status),
                        )}
                      >
                        {TABLE_STATUS_LABELS[table.status]}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{table.seats} seats</p>
                    {canSetStatus && (
                      <Select
                        value={table.status}
                        onValueChange={(value) =>
                          setStatus.mutate({ id: table.id, status: value as TableStatus })
                        }
                      >
                        <SelectTrigger aria-label={`Status of table ${table.code}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TABLE_STATUSES.map((option) => (
                            <SelectItem key={option} value={option}>
                              {TABLE_STATUS_LABELS[option]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function TableDialog({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (payload: { area: string; code: string; seats: number }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [area, setArea] = useState("Main Hall");
  const [code, setCode] = useState("");
  const [seats, setSeats] = useState("4");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          New table
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New table</DialogTitle>
          <DialogDescription>Group tables by area to mirror your real floor.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!code.trim()) {
              toast.error("Table code is required");
              return;
            }
            onSubmit({
              area: area.trim() || "Main Hall",
              code: code.trim().toUpperCase(),
              seats: Number(seats) || 4,
            });
            setOpen(false);
            setCode("");
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="table-area">Area</Label>
            <Input
              id="table-area"
              value={area}
              onChange={(event) => setArea(event.target.value)}
              maxLength={60}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="table-code">Table code</Label>
            <Input
              id="table-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              maxLength={16}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="table-seats">Seats</Label>
            <Input
              id="table-seats"
              type="number"
              min="1"
              max="40"
              value={seats}
              onChange={(event) => setSeats(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Save table
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
