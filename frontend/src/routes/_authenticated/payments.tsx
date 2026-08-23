import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Printer, Receipt, ShieldOff, Wallet } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/inventory";
import {
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  formatClock,
  type Order,
  type OrderItem,
  type Payment,
  type PaymentMethod,
} from "@/lib/pos";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/payments")({
  head: () => ({
    meta: [
      { title: "Payments & Invoices — Synexus RMS" },
      {
        name: "description",
        content:
          "Settlement history by cash, card, wallet and bank transfer, plus a searchable invoice archive with printable receipts.",
      },
      { property: "og:title", content: "Payments & Invoices — Synexus RMS" },
      {
        property: "og:description",
        content: "Settlement history and printable invoice archive.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PaymentsPage,
});

const RANGES = [
  { value: "today", label: "Today" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "all", label: "All time" },
] as const;

type RangeValue = (typeof RANGES)[number]["value"];

function sinceIso(range: RangeValue): string | null {
  if (range === "all") return null;
  const now = new Date();
  if (range === "today") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return start.toISOString();
  }
  return new Date(now.getTime() - Number(range) * 86400000).toISOString();
}

function PaymentsPage() {
  const { can, isAdmin } = useAuth();
  const canView = isAdmin || can("pos_invoice.view");

  const [range, setRange] = useState<RangeValue>("30");
  const [invoice, setInvoice] = useState<Order | null>(null);

  const paymentsQuery = useQuery({
    queryKey: ["payments-history", range],
    queryFn: async (): Promise<Payment[]> => {
      let query = supabase
        .from("payments")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      const since = sinceIso(range);
      if (since) query = query.gte("created_at", since);
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const invoicesQuery = useQuery({
    queryKey: ["invoice-archive", range],
    queryFn: async (): Promise<Order[]> => {
      let query = supabase
        .from("orders")
        .select("*")
        .eq("status", "PAID")
        .order("closed_at", { ascending: false })
        .limit(300);
      const since = sinceIso(range);
      if (since) query = query.gte("created_at", since);
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const deliveryQuery = useQuery({
    queryKey: ["invoice-delivery", invoice?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("delivery_assignments")
        .select("*")
        .eq("order_id", invoice!.id);
      if (error) throw error;
      return data ?? [];
    },
    enabled: Boolean(invoice?.id),
  });

  const invoiceLinesQuery = useQuery({
    queryKey: ["invoice-lines", invoice?.id],
    queryFn: async (): Promise<OrderItem[]> => {
      const { data, error } = await supabase
        .from("order_items")
        .select("*")
        .eq("order_id", invoice!.id)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
    enabled: Boolean(invoice?.id),
  });

  const payments = useMemo(() => paymentsQuery.data ?? [], [paymentsQuery.data]);

  const totals = useMemo(() => {
    const byMethod = new Map<PaymentMethod, number>();
    let total = 0;
    for (const payment of payments) {
      const amount = Number(payment.amount);
      total += amount;
      byMethod.set(payment.method, (byMethod.get(payment.method) ?? 0) + amount);
    }
    return { total, byMethod };
  }, [payments]);

  const orderNumbers = useQuery({
    queryKey: ["payment-order-numbers", range],
    queryFn: async (): Promise<Record<string, string>> => {
      const ids = Array.from(new Set(payments.map((payment) => payment.order_id)));
      if (ids.length === 0) return {};
      const { data, error } = await supabase
        .from("orders")
        .select("id, order_number")
        .in("id", ids);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((row) => [row.id, row.order_number]));
    },
    enabled: canView && payments.length > 0,
  });

  async function printReceipt(invoice: Order | null) {
    if (!invoice) return;
    try {
      const lines = invoiceLinesQuery.data ?? [];
      const deliveries = deliveryQuery.data ?? [];
      const paymentsRes = await supabase.from("payments").select("*").eq("order_id", invoice.id);
      const paymentsList = paymentsRes.data ?? [];
      const deliveryTotal = (deliveries || []).reduce((s, d) => s + Number(d.delivery_fee || 0), 0);

      const rowsHtml = lines
        .map((l) => `
          <tr>
            <td>${Number(l.quantity)} × ${l.name_snapshot}</td>
            <td style="text-align:right">${formatMoney(Number(l.quantity) * Number(l.unit_price))}</td>
          </tr>
        `)
        .join("\n");

      const paymentsHtml = paymentsList
        .map((p: any) => `<div>${p.method} ${formatMoney(Number(p.amount) || 0)}</div>`)
        .join("\n");

      const subtotalN = Number(invoice.subtotal || 0);
      const taxN = Number(invoice.tax_amount || 0);
      const svcN = Number(invoice.service_charge || 0);
      const discountN = Number(invoice.discount_amount || 0);
      const computedTotal = Math.max(0, +(subtotalN + taxN + svcN + deliveryTotal - discountN).toFixed(2));

      const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Receipt ${invoice.order_number}</title>
  <style>
    body{font-family:Arial,Helvetica,sans-serif;font-size:12px;margin:20px}
    .header{margin-bottom:12px}
    table{width:100%;border-collapse:collapse}
    td{padding:4px}
    .right{text-align:right}
    .muted{color:#666;font-size:11px}
    hr{border:none;border-top:1px solid #ddd;margin:12px 0}
  </style>
</head>
<body>
  <div class="header">
    <div><strong>Invoice ${invoice.order_number}</strong></div>
    <div class="muted">${invoice.customer_name ?? ''} ${invoice.customer_phone ?? ''}</div>
    <div class="muted">${new Date(invoice.closed_at || invoice.created_at).toLocaleString()}</div>
  </div>
  <table>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  <hr />
  <div class="right">Subtotal: ${formatMoney(subtotalN)}</div>
  <div class="right">Tax: ${formatMoney(taxN)}</div>
  <div class="right">Service charge: ${formatMoney(svcN)}</div>
  <div class="right">Delivery: ${formatMoney(deliveryTotal)}</div>
  <div class="right">Discount: ${formatMoney(discountN)}</div>
  <div class="right" style="font-weight:bold">Total: ${formatMoney(computedTotal)}</div>
  <hr />
  <div>Payments:</div>
  ${paymentsHtml}
</body>
</html>`;

      // Create a Blob URL for the printable HTML and open it in a new tab.
      // This avoids cross-origin/opener restrictions in embedded browsers (like VS Code webviews).
      const printableHtml = html.replace('</body>', '<script>window.onload=function(){try{window.print();}catch(e){} }; </script></body>');
      const blob = new Blob([printableHtml], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      const w = window.open(url, '_blank');
      if (!w) {
        URL.revokeObjectURL(url);
        window.alert('Unable to open print window (popup blocked)');
        return;
      }
      // Revoke the object URL after a short delay to allow the new window to load.
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch (e) {
          // ignore
        }
      }, 2000);
    } catch (err) {
      console.error(err);
      window.alert("Failed to prepare receipt for printing");
    }
  }


  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view payments"
        body="Your roles don't include the pos_invoice.view permission."
      />
    );
  }

  const invoices = invoicesQuery.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={Wallet}
        title="Payments & Invoices"
        subtitle="Every settled amount, split by tender type, with the invoice behind it."
        action={
          <Select value={range} onValueChange={(value) => setRange(value as RangeValue)}>
            <SelectTrigger className="w-[170px]" aria-label="Filter by period">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGES.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Collected"
          value={formatMoney(totals.total)}
          icon={Wallet}
          tone="primary"
          hint={`${payments.length} settlement${payments.length === 1 ? "" : "s"}`}
          loading={paymentsQuery.isLoading}
        />
        <StatCard
          label="Cash"
          value={formatMoney(totals.byMethod.get("CASH") ?? 0)}
          icon={Wallet}
          loading={paymentsQuery.isLoading}
        />
        <StatCard
          label="Card"
          value={formatMoney(totals.byMethod.get("CARD") ?? 0)}
          icon={Wallet}
          loading={paymentsQuery.isLoading}
        />
        <StatCard
          label="Other tenders"
          value={formatMoney(
            (totals.byMethod.get("WALLET") ?? 0) +
              (totals.byMethod.get("BANK_TRANSFER") ?? 0) +
              (totals.byMethod.get("CREDIT") ?? 0),
          )}
          icon={Wallet}
          loading={paymentsQuery.isLoading}
        />
      </div>

      <Tabs defaultValue="payments">
        <TabsList>
          <TabsTrigger value="payments">Payments ({payments.length})</TabsTrigger>
          <TabsTrigger value="invoices">Invoices ({invoices.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="payments" className="mt-4">
          {paymentsQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : payments.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="No payments in this period"
              body="Settle a ticket at the POS terminal and it will appear here immediately."
            />
          ) : (
            <div className="surface-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3">{formatClock(payment.created_at)}</td>
                      <td className="px-4 py-3 font-medium">
                        {orderNumbers.data?.[payment.order_id] ?? "—"}
                      </td>
                      <td className="px-4 py-3">{PAYMENT_METHOD_LABELS[payment.method]}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {payment.reference ?? "—"}
                      </td>
                      <td className="stat-tabular px-4 py-3 text-right">
                        {formatMoney(payment.amount)}
                      </td>
                      <td className="stat-tabular px-4 py-3 text-right text-muted-foreground">
                        {formatMoney(payment.change_amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="invoices" className="mt-4">
          {invoicesQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : invoices.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No invoices yet"
              body="An invoice is created the moment an order is settled in full."
            />
          ) : (
            <div className="surface-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Invoice</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Settled</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((order) => (
                    <tr key={order.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3 font-medium">{order.order_number}</td>
                      <td className="px-4 py-3">{ORDER_TYPE_LABELS[order.order_type]}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {order.customer_name ?? "Walk-in"}
                      </td>
                      <td className="px-4 py-3">{formatClock(order.closed_at)}</td>
                      <td className="stat-tabular px-4 py-3 text-right">
                        {formatMoney(order.total_amount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => setInvoice(order)}>
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(invoice)} onOpenChange={(open) => !open && setInvoice(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invoice {invoice?.order_number}</DialogTitle>
            <DialogDescription>
              {invoice ? ORDER_TYPE_LABELS[invoice.order_type] : ""} ·{" "}
              {formatClock(invoice?.closed_at)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            {(invoiceLinesQuery.data ?? []).map((line) => (
              <div key={line.id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  {Number(line.quantity)} × {line.name_snapshot}
                </span>
                <span className="stat-tabular">
                  {formatMoney(Number(line.quantity) * Number(line.unit_price))}
                </span>
              </div>
            ))}
            <div className="space-y-1 border-t border-border pt-2">
              <SummaryRow label="Subtotal" value={formatMoney(invoice?.subtotal)} />
              <SummaryRow label="Tax" value={formatMoney(invoice?.tax_amount)} />
              <SummaryRow label="Service charge" value={formatMoney(invoice?.service_charge)} />
              <SummaryRow
                label="Delivery"
                value={formatMoney((deliveryQuery.data ?? []).reduce((s, d) => s + Number(d.delivery_fee || 0), 0))}
              />
              <SummaryRow label="Discount" value={formatMoney(invoice?.discount_amount)} />
              <div className="flex justify-between pt-1 font-display text-base font-semibold">
                <span>Total</span>
                <span className="stat-tabular">
                  {(() => {
                    const subtotalN = Number(invoice?.subtotal || 0);
                    const taxN = Number(invoice?.tax_amount || 0);
                    const svcN = Number(invoice?.service_charge || 0);
                    const deliveryN = (deliveryQuery.data ?? []).reduce((s, d) => s + Number(d.delivery_fee || 0), 0);
                    const discountN = Number(invoice?.discount_amount || 0);
                    const computed = Math.max(0, +(subtotalN + taxN + svcN + deliveryN - discountN).toFixed(2));
                    return formatMoney(computed);
                  })()}
                </span>
              </div>
            </div>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => void printReceipt(invoice)}
            >
              <Printer className="mr-2 size-4" />
              Print receipt
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-muted-foreground">
      <span>{label}</span>
      <span className="stat-tabular">{value}</span>
    </div>
  );
}
