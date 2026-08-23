import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ListOrdered, ShieldOff } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/inventory";
import {
  ORDER_STATUS_LABELS,
  ORDER_TYPE_LABELS,
  formatClock,
  posTone,
  type Order,
  type OrderItem,
  type OrderStatus,
} from "@/lib/pos";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

export const Route = createFileRoute("/_authenticated/orders")({
  head: () => ({
    meta: [
      { title: "Order History — Synexus RMS" },
      {
        name: "description",
        content:
          "Searchable archive of every dine-in, takeaway and delivery order with items, taxes, payments and settlement times.",
      },
      { property: "og:title", content: "Order History — Synexus RMS" },
      {
        property: "og:description",
        content: "Every order with items, taxes and settlement detail.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OrdersPage,
});

const STATUS_FILTERS: (OrderStatus | "ALL")[] = [
  "ALL",
  "OPEN",
  "SENT",
  "PREPARING",
  "READY",
  "SERVED",
  "PAID",
  "VOID",
];

function OrdersPage() {
  const { can, isAdmin, company } = useAuth();
  const [status, setStatus] = useState<OrderStatus | "ALL">("ALL");
  const [selected, setSelected] = useState<Order | null>(null);

  const canView = isAdmin || can("order.view");
  const symbol = company?.currency_code ?? "Rs";

  const ordersQuery = useQuery({
    queryKey: ["orders-history", status],
    queryFn: async (): Promise<Order[]> => {
      let query = supabase
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (status !== "ALL") query = query.eq("status", status);
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view orders"
        body="Your roles don't include the order.view permission."
      />
    );
  }

  const orders = ordersQuery.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={ListOrdered}
        title="Order History"
        subtitle="Every ticket raised at the terminal, with its full financial trail."
        action={
          <Select value={status} onValueChange={(value) => setStatus(value as OrderStatus | "ALL")}>
            <SelectTrigger className="w-[180px]" aria-label="Filter by status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_FILTERS.map((option) => (
                <SelectItem key={option} value={option}>
                  {option === "ALL" ? "All statuses" : ORDER_STATUS_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      {ordersQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ListOrdered}
          title="No orders yet"
          body="Orders appear here as soon as the first ticket is opened at the POS terminal."
        />
      ) : (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Order</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Opened</th>
                <th className="px-4 py-3 text-right font-semibold">Total</th>
                <th className="px-4 py-3 text-right font-semibold">Paid</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-3 font-medium">{order.order_number}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {ORDER_TYPE_LABELS[order.order_type]}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                        posTone(order.status),
                      )}
                    >
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {formatClock(order.created_at)}
                  </td>
                  <td className="stat-tabular px-4 py-3 text-right">
                    {formatMoney(order.total_amount, symbol)}
                  </td>
                  <td className="stat-tabular px-4 py-3 text-right text-muted-foreground">
                    {formatMoney(order.paid_amount, symbol)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="outline" onClick={() => setSelected(order)}>
                      View
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <OrderDetailDialog
        order={selected}
        symbol={symbol}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}

function OrderDetailDialog({
  order,
  symbol,
  onClose,
}: {
  order: Order | null;
  symbol: string;
  onClose: () => void;
}) {
  const itemsQuery = useQuery({
    queryKey: ["order-items", order?.id],
    queryFn: async (): Promise<OrderItem[]> => {
      const { data, error } = await supabase
        .from("order_items")
        .select("*")
        .eq("order_id", order!.id)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
    enabled: Boolean(order?.id),
  });

  return (
    <Dialog open={Boolean(order)} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{order?.order_number ?? "Order"}</DialogTitle>
          <DialogDescription>
            {order ? ORDER_TYPE_LABELS[order.order_type] : ""} ·{" "}
            {order ? ORDER_STATUS_LABELS[order.status] : ""} · {order?.guest_count ?? 0} guests
          </DialogDescription>
        </DialogHeader>

        {itemsQuery.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <ul className="divide-y divide-border/60 text-sm">
            {(itemsQuery.data ?? []).map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{item.name_snapshot}</span>
                  <span className="text-xs text-muted-foreground">
                    {Number(item.quantity)} × {formatMoney(item.unit_price, symbol)}
                  </span>
                </span>
                <span className="stat-tabular shrink-0">
                  {formatMoney(Number(item.quantity) * Number(item.unit_price), symbol)}
                </span>
              </li>
            ))}
            {(itemsQuery.data ?? []).length === 0 && (
              <li className="py-3 text-muted-foreground">No lines on this order.</li>
            )}
          </ul>
        )}

        {order && (
          <dl className="space-y-1.5 border-t border-border pt-4 text-sm">
            <Row label="Subtotal" value={formatMoney(order.subtotal, symbol)} />
            <Row label="Discount" value={formatMoney(order.discount_amount, symbol)} />
            <Row label="Tax" value={formatMoney(order.tax_amount, symbol)} />
            <Row label="Service charge" value={formatMoney(order.service_charge, symbol)} />
            <Row label="Total" value={formatMoney(order.total_amount, symbol)} strong />
            <Row label="Paid" value={formatMoney(order.paid_amount, symbol)} />
          </dl>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className={strong ? "font-semibold" : "text-muted-foreground"}>{label}</dt>
      <dd className={cn("stat-tabular", strong && "font-semibold")}>{value}</dd>
    </div>
  );
}
