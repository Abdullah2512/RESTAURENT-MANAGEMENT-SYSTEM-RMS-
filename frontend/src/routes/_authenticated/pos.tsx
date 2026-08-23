import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Loader2, Minus, Plus, Send, ShieldOff, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/inventory";
import {
  ORDER_STATUS_LABELS,
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  posTone,
  type DiningTable,
  type MenuCategory,
  type MenuItem,
  type Order,
  type OrderItem,
  type OrderType,
  type PaymentMethod,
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

export const Route = createFileRoute("/_authenticated/pos")({
  head: () => ({
    meta: [
      { title: "POS Terminal — Synexus RMS" },
      {
        name: "description",
        content:
          "Take dine-in, takeaway and delivery orders, fire tickets to the kitchen and settle payments with automatic tax and service charge.",
      },
      { property: "og:title", content: "POS Terminal — Synexus RMS" },
      { property: "og:description", content: "Take orders, fire tickets, settle payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PosPage,
});

function PosPage() {
  const { can, isAdmin, company, profile, branches, user } = useAuth();
  const queryClient = useQueryClient();

  const canView = isAdmin || can("order.view");
  const canSell = isAdmin || can("order.create");
  const canPay = isAdmin || can("pos_invoice.pay");
  const branchId = profile?.default_branch_id ?? branches[0]?.id ?? null;

  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string>("ALL");
  const [orderType, setOrderType] = useState<OrderType>("DINE_IN");
  const [tableId, setTableId] = useState<string>("");
  const [payOpen, setPayOpen] = useState(false);

  const categoriesQuery = useQuery({
    queryKey: ["menu-categories"],
    queryFn: async (): Promise<MenuCategory[]> => {
      const { data, error } = await supabase
        .from("menu_categories")
        .select("*")
        .eq("is_active", true)
        .order("display_order")
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const itemsQuery = useQuery({
    queryKey: ["menu-items", "available"],
    queryFn: async (): Promise<MenuItem[]> => {
      const { data, error } = await supabase
        .from("menu_items")
        .select("*")
        .eq("is_active", true)
        .eq("is_available", true)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const tablesQuery = useQuery({
    queryKey: ["dining-tables"],
    queryFn: async (): Promise<DiningTable[]> => {
      const { data, error } = await supabase
        .from("dining_tables")
        .select("*")
        .eq("is_active", true)
        .order("code");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const openOrdersQuery = useQuery({
    queryKey: ["pos-open-orders"],
    queryFn: async (): Promise<Order[]> => {
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .not("status", "in", "(PAID,VOID)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
    refetchInterval: 20000,
  });

  const activeOrder = useMemo(
    () => (openOrdersQuery.data ?? []).find((order) => order.id === activeOrderId) ?? null,
    [openOrdersQuery.data, activeOrderId],
  );

  const linesQuery = useQuery({
    queryKey: ["pos-order-items", activeOrderId],
    queryFn: async (): Promise<OrderItem[]> => {
      const { data, error } = await supabase
        .from("order_items")
        .select("*")
        .eq("order_id", activeOrderId!)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
    enabled: Boolean(activeOrderId),
  });

  function refreshOrder() {
    void queryClient.invalidateQueries({ queryKey: ["pos-open-orders"] });
    void queryClient.invalidateQueries({ queryKey: ["pos-order-items"] });
    void queryClient.invalidateQueries({ queryKey: ["dining-tables"] });
  }

  const addItem = useMutation({
    mutationFn: async (item: MenuItem) => {
      if (!company?.id) throw new Error("No company context");
      if (!branchId) throw new Error("No branch assigned to your profile");

      let orderId = activeOrderId;
      if (!orderId) {
        const { data: order, error: orderError } = await supabase
          .from("orders")
          .insert({
            company_id: company.id,
            branch_id: branchId,
            // Temporary client-side unique order number to avoid DB race on generation
            order_number: `ORD-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.floor(Math.random()*900000).toString().padStart(6,'0')}`,
            order_type: orderType,
            table_id: orderType === "DINE_IN" && tableId ? tableId : null,
            created_by: user?.id ?? null,
          })
          .select("id")
          .single();
        if (orderError) throw orderError;
        orderId = order.id;

        if (orderType === "DINE_IN" && tableId) {
          await supabase.from("dining_tables").update({ status: "SEATED" }).eq("id", tableId);
        }
      }

      const existing = (linesQuery.data ?? []).find(
        (line) => line.menu_item_id === item.id && line.status === "NEW",
      );
      if (existing) {
        const { error } = await supabase
          .from("order_items")
          .update({ quantity: Number(existing.quantity) + 1 })
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("order_items").insert({
          company_id: company.id,
          order_id: orderId,
          menu_item_id: item.id,
          name_snapshot: item.name,
          quantity: 1,
          unit_price: Number(item.price),
          tax_percent: Number(item.tax_percent),
          station: item.station,
        });
        if (error) throw error;
      }
      return orderId;
    },
    onSuccess: (orderId) => {
      setActiveOrderId(orderId);
      refreshOrder();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const changeQuantity = useMutation({
    mutationFn: async (input: { line: OrderItem; delta: number }) => {
      const next = Number(input.line.quantity) + input.delta;
      if (next <= 0) {
        const { error } = await supabase.from("order_items").delete().eq("id", input.line.id);
        if (error) throw error;
        return;
      }
      const { error } = await supabase
        .from("order_items")
        .update({ quantity: next })
        .eq("id", input.line.id);
      if (error) throw error;
    },
    onSuccess: refreshOrder,
    onError: (error: Error) => toast.error(error.message),
  });

  const removeLine = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("order_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: refreshOrder,
    onError: (error: Error) => toast.error(error.message),
  });

  const sendToKitchen = useMutation({
    mutationFn: async (order: Order) => {
      const now = new Date().toISOString();
      const { error: orderError } = await supabase
        .from("orders")
        .update({ status: "SENT", sent_at: order.sent_at ?? now })
        .eq("id", order.id);
      if (orderError) throw orderError;
      const { error } = await supabase
        .from("order_items")
        .update({ fired_at: now })
        .eq("order_id", order.id)
        .is("fired_at", null);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Ticket sent to the kitchen");
      refreshOrder();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const setDiscount = useMutation({
    mutationFn: async (input: { id: string; amount: number }) => {
      const { error } = await supabase
        .from("orders")
        .update({ discount_amount: input.amount })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: refreshOrder,
    onError: (error: Error) => toast.error(error.message),
  });

  const takePayment = useMutation({
    mutationFn: async (input: { order: Order; method: PaymentMethod; tendered: number }) => {
      if (!company?.id) throw new Error("No company context");
      const due = Number(input.order.total_amount) - Number(input.order.paid_amount);
      const amount = Math.min(input.tendered, due);
      const { error } = await supabase.from("payments").insert({
        company_id: company.id,
        branch_id: input.order.branch_id,
        order_id: input.order.id,
        method: input.method,
        amount,
        tendered: input.tendered,
        change_amount: Math.max(input.tendered - due, 0),
        received_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Payment recorded");
      setPayOpen(false);
      setActiveOrderId(null);
      refreshOrder();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't use the terminal"
        body="Your roles don't include the order.view permission."
      />
    );
  }

  const items = itemsQuery.data ?? [];
  const visibleItems =
    categoryId === "ALL" ? items : items.filter((item) => item.category_id === categoryId);
  const lines = linesQuery.data ?? [];
  const freeTables = (tablesQuery.data ?? []).filter((table) => table.status !== "BILLED");

  return (
    <div className="space-y-6">
      <PageHeader
        icon={CreditCard}
        title="POS Terminal"
        subtitle="Tap dishes to build a ticket. Tax and service charge are applied automatically."
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              variant={categoryId === "ALL" ? "default" : "secondary"}
              size="sm"
              onClick={() => setCategoryId("ALL")}
            >
              All
            </Button>
            {(categoriesQuery.data ?? []).map((category) => (
              <Button
                key={category.id}
                variant={categoryId === category.id ? "default" : "secondary"}
                size="sm"
                onClick={() => setCategoryId(category.id)}
              >
                {category.name}
              </Button>
            ))}
          </div>

          {itemsQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : visibleItems.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title="No dishes available"
              body="Add dishes on the Menu screen, or switch availability back on."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {visibleItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={!canSell || addItem.isPending}
                  onClick={() => addItem.mutate(item)}
                  className="surface-card p-4 text-left transition hover:border-primary/50 disabled:opacity-60"
                >
                  <p className="font-medium leading-tight">{item.name}</p>
                  <p className="stat-tabular mt-2 text-sm text-muted-foreground">
                    {formatMoney(item.price)}
                  </p>
                </button>
              ))}
            </div>
          )}

          {(openOrdersQuery.data ?? []).length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Open orders
              </p>
              <div className="flex flex-wrap gap-2">
                {(openOrdersQuery.data ?? []).map((order) => (
                  <Button
                    key={order.id}
                    size="sm"
                    variant={order.id === activeOrderId ? "default" : "outline"}
                    onClick={() => setActiveOrderId(order.id)}
                  >
                    {order.order_number} · {formatMoney(order.total_amount)}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>

        <aside className="surface-card space-y-4 p-4">
          {activeOrder ? (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-display font-semibold">{activeOrder.order_number}</p>
                  <p className="text-xs text-muted-foreground">
                    {ORDER_TYPE_LABELS[activeOrder.order_type]}
                  </p>
                </div>
                <span
                  className={cn(
                    "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                    posTone(activeOrder.status),
                  )}
                >
                  {ORDER_STATUS_LABELS[activeOrder.status]}
                </span>
              </div>
              <div className="space-y-2">
                {lines.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No lines yet.</p>
                ) : (
                  lines.map((line) => (
                    <div key={line.id} className="flex items-center gap-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{line.name_snapshot}</p>
                        <p className="stat-tabular text-xs text-muted-foreground">
                          {formatMoney(line.unit_price)} · {line.status}
                        </p>
                      </div>
                      <Button
                        size="icon"
                        variant="outline"
                        className="size-7"
                        aria-label="Decrease quantity"
                        onClick={() => changeQuantity.mutate({ line, delta: -1 })}
                      >
                        <Minus className="size-3" />
                      </Button>
                      <span className="stat-tabular w-6 text-center">
                        {Number(line.quantity)}
                      </span>
                      <Button
                        size="icon"
                        variant="outline"
                        className="size-7"
                        aria-label="Increase quantity"
                        onClick={() => changeQuantity.mutate({ line, delta: 1 })}
                      >
                        <Plus className="size-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        aria-label="Remove line"
                        onClick={() => removeLine.mutate(line.id)}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-1.5 border-t border-border pt-3 text-sm">
                <Row label="Subtotal" value={formatMoney(activeOrder.subtotal)} />
                <Row label="Tax" value={formatMoney(activeOrder.tax_amount)} />
                <Row label="Service charge" value={formatMoney(activeOrder.service_charge)} />
                <Row label="Discount" value={formatMoney(activeOrder.discount_amount)} />
                <div className="flex items-center justify-between pt-1 font-display text-base font-semibold">
                  <span>Total</span>
                  <span className="stat-tabular">{formatMoney(activeOrder.total_amount)}</span>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="pos-discount">Discount amount</Label>
                <Input
                  id="pos-discount"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={Number(activeOrder.discount_amount)}
                  onBlur={(event) =>
                    setDiscount.mutate({
                      id: activeOrder.id,
                      amount: Math.max(Number(event.target.value) || 0, 0),
                    })
                  }
                />
              </div>

              <div className="grid gap-2">
                <Button
                  variant="secondary"
                  disabled={lines.length === 0 || sendToKitchen.isPending}
                  onClick={() => sendToKitchen.mutate(activeOrder)}
                >
                  {sendToKitchen.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  Send to kitchen
                </Button>
                <Button
                  disabled={!canPay || lines.length === 0}
                  onClick={() => setPayOpen(true)}
                >
                  <CreditCard className="size-4" />
                  Settle payment
                </Button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <p className="font-display font-semibold">New order</p>
              <div className="space-y-2">
                <Label>Order type</Label>
                <Select
                  value={orderType}
                  onValueChange={(value) => setOrderType(value as OrderType)}
                >
                  <SelectTrigger aria-label="Order type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(["DINE_IN", "TAKEAWAY", "DELIVERY"] as OrderType[]).map((option) => (
                      <SelectItem key={option} value={option}>
                        {ORDER_TYPE_LABELS[option]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {orderType === "DINE_IN" && (
                <div className="space-y-2">
                  <Label>Table</Label>
                  <Select value={tableId} onValueChange={setTableId}>
                    <SelectTrigger aria-label="Table">
                      <SelectValue placeholder="Select table" />
                    </SelectTrigger>
                    <SelectContent>
                      {freeTables.map((table) => (
                        <SelectItem key={table.id} value={table.id}>
                          {table.code} · {table.area}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                Tap a dish to open the ticket.
              </p>
            </div>
          )}
        </aside>
      </div>

      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Settle payment</DialogTitle>
            <DialogDescription>
              {activeOrder
                ? `Due ${formatMoney(
                    Number(activeOrder.total_amount) - Number(activeOrder.paid_amount),
                  )}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {activeOrder && (
            <PaymentForm
              due={Number(activeOrder.total_amount) - Number(activeOrder.paid_amount)}
              pending={takePayment.isPending}
              onSubmit={(method, tendered) =>
                takePayment.mutate({ order: activeOrder, method, tendered })
              }
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-muted-foreground">
      <span>{label}</span>
      <span className="stat-tabular text-foreground">{value}</span>
    </div>
  );
}

function PaymentForm({
  due,
  pending,
  onSubmit,
}: {
  due: number;
  pending: boolean;
  onSubmit: (method: PaymentMethod, tendered: number) => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [tendered, setTendered] = useState(String(due.toFixed(2)));
  const change = Math.max((Number(tendered) || 0) - due, 0);

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const value = Number(tendered) || 0;
        if (value <= 0) {
          toast.error("Enter the amount received");
          return;
        }
        onSubmit(method, value);
      }}
    >
      <div className="space-y-2">
        <Label>Method</Label>
        <Select value={method} onValueChange={(value) => setMethod(value as PaymentMethod)}>
          <SelectTrigger aria-label="Payment method">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((option) => (
              <SelectItem key={option} value={option}>
                {PAYMENT_METHOD_LABELS[option]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="pay-tendered">Amount received</Label>
        <Input
          id="pay-tendered"
          type="number"
          min="0"
          step="0.01"
          value={tendered}
          onChange={(event) => setTendered(event.target.value)}
          required
        />
      </div>
      <p className="text-sm text-muted-foreground">
        Change due <span className="stat-tabular text-foreground">{formatMoney(change)}</span>
      </p>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          Record payment
        </Button>
      </DialogFooter>
    </form>
  );
}
