import { useEffect, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChefHat, ShieldOff } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import {
  ORDER_ITEM_STATUS_LABELS,
  STATION_LABELS,
  formatClock,
  minutesSince,
  posTone,
  type Order,
  type OrderItem,
  type OrderItemStatus,
} from "@/lib/pos";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/kitchen")({
  head: () => ({
    meta: [
      { title: "Kitchen Display — Synexus RMS" },
      {
        name: "description",
        content:
          "Realtime kitchen display: fired tickets grouped by order with prep timers and one-tap start, ready and served actions.",
      },
      { property: "og:title", content: "Kitchen Display — Synexus RMS" },
      { property: "og:description", content: "Realtime tickets with prep timers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: KitchenPage,
});

const COLUMNS: { status: OrderItemStatus; next: OrderItemStatus | null; action: string }[] = [
  { status: "NEW", next: "PREPARING", action: "Start" },
  { status: "PREPARING", next: "READY", action: "Mark ready" },
  { status: "READY", next: "SERVED", action: "Mark served" },
];

function KitchenPage() {
  const { can, isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const canView = isAdmin || can("kitchen_ticket.view");
  const canUpdate = isAdmin || can("kitchen_ticket.status");

  const ticketsQuery = useQuery({
    queryKey: ["kds-items"],
    queryFn: async (): Promise<OrderItem[]> => {
      const { data, error } = await supabase
        .from("order_items")
        .select("*")
        .in("status", ["NEW", "PREPARING", "READY"])
        .not("fired_at", "is", null)
        .order("fired_at");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
    refetchInterval: 30000,
  });

  const ordersQuery = useQuery({
    queryKey: ["kds-orders"],
    queryFn: async (): Promise<Order[]> => {
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .not("status", "in", "(PAID,VOID)");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  useEffect(() => {
    if (!canView) return;
    const channel = supabase
      .channel("kds")
      .on("postgres_changes", { event: "*", schema: "public", table: "order_items" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["kds-items"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["kds-orders"] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [canView, queryClient]);

  const advance = useMutation({
    mutationFn: async (input: { id: string; status: OrderItemStatus }) => {
      const patch: { status: OrderItemStatus; ready_at?: string } = { status: input.status };
      if (input.status === "READY") patch.ready_at = new Date().toISOString();
      const { error } = await supabase.from("order_items").update(patch).eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["kds-items"] });
      void queryClient.invalidateQueries({ queryKey: ["kds-orders"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const orderLabel = useMemo(() => {
    const map = new Map<string, Order>();
    for (const order of ordersQuery.data ?? []) map.set(order.id, order);
    return map;
  }, [ordersQuery.data]);

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view the kitchen display"
        body="Your roles don't include the kitchen_ticket.view permission."
      />
    );
  }

  const tickets = ticketsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ChefHat}
        title="Kitchen Display"
        subtitle="Live board — tickets appear the moment the POS fires them."
      />

      {ticketsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : tickets.length === 0 ? (
        <EmptyState
          icon={ChefHat}
          title="No live tickets"
          body="Fired orders from the POS terminal will show up here instantly."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {COLUMNS.map((column) => {
            const columnTickets = tickets.filter((ticket) => ticket.status === column.status);
            return (
              <section key={column.status} className="space-y-3">
                <header className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold uppercase tracking-wide">
                    {ORDER_ITEM_STATUS_LABELS[column.status]}
                  </h2>
                  <span className="stat-tabular text-xs text-muted-foreground">
                    {columnTickets.length}
                  </span>
                </header>
                <div className="space-y-3">
                  {columnTickets.map((ticket) => {
                    const order = orderLabel.get(ticket.order_id);
                    const waited = minutesSince(ticket.fired_at);
                    return (
                      <article key={ticket.id} className="surface-card space-y-2 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-medium leading-tight">
                              {Number(ticket.quantity)} × {ticket.name_snapshot}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {order?.order_number ?? "Order"} ·{" "}
                              {STATION_LABELS[ticket.station]}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "inline-flex shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium",
                              waited >= 15 ? posTone("VOID") : posTone(ticket.status),
                            )}
                          >
                            {waited}m
                          </span>
                        </div>
                        {ticket.notes && (
                          <p className="text-xs text-muted-foreground">Note: {ticket.notes}</p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          Fired {formatClock(ticket.fired_at)}
                        </p>
                        {canUpdate && column.next && (
                          <Button
                            size="sm"
                            className="w-full"
                            disabled={advance.isPending}
                            onClick={() =>
                              advance.mutate({ id: ticket.id, status: column.next! })
                            }
                          >
                            {column.action}
                          </Button>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
