import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BadgeDollarSign,
  FileBarChart,
  Package,
  ShieldOff,
  ShoppingCart,
  TrendingUp,
  Trash2,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney, formatQuantity } from "@/lib/inventory";
import { ORDER_TYPE_LABELS, PAYMENT_METHOD_LABELS, type OrderType, type PaymentMethod } from "@/lib/pos";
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

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [
      { title: "Reports & Analytics — Synexus RMS" },
      {
        name: "description",
        content:
          "Sales, menu profitability, purchasing, wastage, expenses and inventory valuation reports built on posted transactions.",
      },
      { property: "og:title", content: "Reports & Analytics — Synexus RMS" },
      {
        property: "og:description",
        content: "Sales, purchasing, wastage and profit reporting on live data.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ReportsPage,
});

const RANGES = [
  { value: "today", label: "Today" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
] as const;

type RangeValue = (typeof RANGES)[number]["value"];

function sinceIso(range: RangeValue): string {
  const now = new Date();
  if (range === "today") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  }
  return new Date(now.getTime() - Number(range) * 86400000).toISOString();
}

function ReportsPage() {
  const { can, isAdmin } = useAuth();
  const canView = isAdmin || can("report.view");
  const [range, setRange] = useState<RangeValue>("30");
  const since = sinceIso(range);

  const salesQuery = useQuery({
    queryKey: ["report-sales", range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(
          "id, order_type, status, subtotal, tax_amount, service_charge, discount_amount, total_amount",
        )
        .eq("status", "PAID")
        .gte("created_at", since)
        .limit(2000);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const itemsQuery = useQuery({
    queryKey: ["report-items", range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("order_items")
        .select("name_snapshot, quantity, unit_price, status")
        .neq("status", "VOID")
        .gte("created_at", since)
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const paymentsQuery = useQuery({
    queryKey: ["report-payments", range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select("method, amount")
        .gte("created_at", since)
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const purchasesQuery = useQuery({
    queryKey: ["report-purchases", range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_orders")
        .select("status, total_amount")
        .gte("created_at", since)
        .limit(2000);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const expensesQuery = useQuery({
    queryKey: ["report-expenses", range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("expenses")
        .select("amount, status")
        .eq("status", "APPROVED")
        .gte("created_at", since)
        .limit(2000);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const stockQuery = useQuery({
    queryKey: ["report-stock"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_on_hand")
        .select("quantity, average_cost, item_id, inventory_items(name, reorder_level)")
        .limit(2000);
      if (error) throw error;
      return (data ?? []) as Array<{
        quantity: number;
        average_cost: number;
        item_id: string;
        inventory_items: { name: string; reorder_level: number } | null;
      }>;
    },
    enabled: canView,
  });

  const wastageQuery = useQuery({
    queryKey: ["report-wastage", range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_ledger")
        .select("quantity, unit_cost, source_type")
        .eq("source_type", "WASTAGE")
        .gte("created_at", since)
        .limit(2000);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const sales = salesQuery.data ?? [];
  const netSales = sales.reduce((sum, row) => sum + Number(row.subtotal) - Number(row.discount_amount), 0);
  const grossSales = sales.reduce((sum, row) => sum + Number(row.total_amount), 0);
  const taxCollected = sales.reduce((sum, row) => sum + Number(row.tax_amount), 0);
  const serviceCharge = sales.reduce((sum, row) => sum + Number(row.service_charge), 0);
  const averageTicket = sales.length ? grossSales / sales.length : 0;

  const byType = useMemo(() => {
    const map = new Map<OrderType, { count: number; total: number }>();
    for (const row of sales) {
      const current = map.get(row.order_type) ?? { count: 0, total: 0 };
      map.set(row.order_type, {
        count: current.count + 1,
        total: current.total + Number(row.total_amount),
      });
    }
    return Array.from(map.entries());
  }, [sales]);

  const topItems = useMemo(() => {
    const map = new Map<string, { quantity: number; revenue: number }>();
    for (const line of itemsQuery.data ?? []) {
      const current = map.get(line.name_snapshot) ?? { quantity: 0, revenue: 0 };
      map.set(line.name_snapshot, {
        quantity: current.quantity + Number(line.quantity),
        revenue: current.revenue + Number(line.quantity) * Number(line.unit_price),
      });
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1].revenue - a[1].revenue)
      .slice(0, 15);
  }, [itemsQuery.data]);

  const tenderMix = useMemo(() => {
    const map = new Map<PaymentMethod, number>();
    for (const payment of paymentsQuery.data ?? []) {
      map.set(payment.method, (map.get(payment.method) ?? 0) + Number(payment.amount));
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [paymentsQuery.data]);

  const purchaseTotal = (purchasesQuery.data ?? [])
    .filter((row) => row.status !== "CANCELLED")
    .reduce((sum, row) => sum + Number(row.total_amount), 0);
  const expenseTotal = (expensesQuery.data ?? []).reduce((sum, row) => sum + Number(row.amount), 0);
  const wastageCost = (wastageQuery.data ?? []).reduce(
    (sum, row) => sum + Number(row.quantity) * Number(row.unit_cost),
    0,
  );
  const stockValue = (stockQuery.data ?? []).reduce(
    (sum, row) => sum + Number(row.quantity) * Number(row.average_cost),
    0,
  );
  const lowStock = (stockQuery.data ?? []).filter(
    (row) => Number(row.quantity) <= Number(row.inventory_items?.reorder_level ?? 0),
  );

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view reports"
        body="Your roles don't include the report.view permission."
      />
    );
  }

  const loading = salesQuery.isLoading || itemsQuery.isLoading;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={FileBarChart}
        title="Reports & Analytics"
        subtitle="Sales, menu performance, purchasing, wastage and profitability computed from posted transactions."
        action={
          <Select value={range} onValueChange={(value) => setRange(value as RangeValue)}>
            <SelectTrigger className="w-[170px]" aria-label="Reporting period">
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
          label="Gross sales"
          value={formatMoney(grossSales)}
          hint={`${sales.length} settled orders`}
          icon={TrendingUp}
          tone="primary"
          loading={loading}
        />
        <StatCard
          label="Net sales"
          value={formatMoney(netSales)}
          hint="After discounts, before tax"
          icon={BadgeDollarSign}
          loading={loading}
        />
        <StatCard
          label="Average ticket"
          value={formatMoney(averageTicket)}
          icon={FileBarChart}
          loading={loading}
        />
        <StatCard
          label="Stock value"
          value={formatMoney(stockValue)}
          hint={`${lowStock.length} item(s) at or below reorder level`}
          icon={Package}
          tone={lowStock.length ? "warning" : "success"}
          loading={stockQuery.isLoading}
        />
      </div>

      <Tabs defaultValue="sales">
        <TabsList>
          <TabsTrigger value="sales">Sales</TabsTrigger>
          <TabsTrigger value="menu">Menu</TabsTrigger>
          <TabsTrigger value="inventory">Inventory</TabsTrigger>
          <TabsTrigger value="pl">Profit & loss</TabsTrigger>
        </TabsList>

        <TabsContent value="sales" className="mt-4 grid gap-4 lg:grid-cols-2">
          <ReportTable
            title="Sales by order type"
            columns={["Channel", "Orders", "Revenue"]}
            rows={byType.map(([type, value]) => [
              ORDER_TYPE_LABELS[type],
              String(value.count),
              formatMoney(value.total),
            ])}
            loading={salesQuery.isLoading}
          />
          <ReportTable
            title="Tender mix"
            columns={["Method", "", "Collected"]}
            rows={tenderMix.map(([method, amount]) => [
              PAYMENT_METHOD_LABELS[method],
              "",
              formatMoney(amount),
            ])}
            loading={paymentsQuery.isLoading}
          />
        </TabsContent>

        <TabsContent value="menu" className="mt-4">
          <ReportTable
            title="Top selling items"
            columns={["Item", "Qty sold", "Revenue"]}
            rows={topItems.map(([name, value]) => [
              name,
              formatQuantity(value.quantity),
              formatMoney(value.revenue),
            ])}
            loading={itemsQuery.isLoading}
          />
        </TabsContent>

        <TabsContent value="inventory" className="mt-4 grid gap-4 lg:grid-cols-2">
          <ReportTable
            title="Inventory valuation"
            columns={["Item", "On hand", "Value"]}
            rows={(stockQuery.data ?? [])
              .slice()
              .sort(
                (a, b) =>
                  Number(b.quantity) * Number(b.average_cost) -
                  Number(a.quantity) * Number(a.average_cost),
              )
              .slice(0, 20)
              .map((row) => [
                row.inventory_items?.name ?? "Item",
                formatQuantity(row.quantity),
                formatMoney(Number(row.quantity) * Number(row.average_cost)),
              ])}
            loading={stockQuery.isLoading}
          />
          <ReportTable
            title="Reorder alerts"
            columns={["Item", "On hand", "Reorder level"]}
            rows={lowStock.map((row) => [
              row.inventory_items?.name ?? "Item",
              formatQuantity(row.quantity),
              formatQuantity(row.inventory_items?.reorder_level ?? 0),
            ])}
            loading={stockQuery.isLoading}
          />
        </TabsContent>

        <TabsContent value="pl" className="mt-4 grid gap-4 lg:grid-cols-2">
          <ReportTable
            title="Operating summary"
            columns={["Line", "", "Amount"]}
            rows={[
              ["Net sales", "", formatMoney(netSales)],
              ["Service charge", "", formatMoney(serviceCharge)],
              ["Tax collected (payable)", "", formatMoney(taxCollected)],
              ["Purchases", "", formatMoney(purchaseTotal)],
              ["Approved expenses", "", formatMoney(expenseTotal)],
              ["Wastage write-off", "", formatMoney(wastageCost)],
              [
                "Operating result",
                "",
                formatMoney(netSales + serviceCharge - purchaseTotal - expenseTotal - wastageCost),
              ],
            ]}
            loading={purchasesQuery.isLoading || expensesQuery.isLoading}
          />
          <div className="grid gap-4">
            <StatCard
              label="Purchases"
              value={formatMoney(purchaseTotal)}
              icon={ShoppingCart}
              loading={purchasesQuery.isLoading}
            />
            <StatCard
              label="Wastage cost"
              value={formatMoney(wastageCost)}
              icon={Trash2}
              tone={wastageCost > 0 ? "warning" : "default"}
              loading={wastageQuery.isLoading}
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ReportTable({
  title,
  columns,
  rows,
  loading,
}: {
  title: string;
  columns: string[];
  rows: string[][];
  loading?: boolean;
}) {
  return (
    <section className="surface-card overflow-hidden">
      <h2 className="border-b border-border px-4 py-3 font-display text-sm font-semibold">
        {title}
      </h2>
      {loading ? (
        <Skeleton className="m-4 h-40" />
      ) : rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          No data for this period yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                {columns.map((column, index) => (
                  <th
                    key={column + index}
                    className={index === columns.length - 1 ? "px-4 py-2 text-right" : "px-4 py-2"}
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b border-border/60 last:border-0">
                  {row.map((cell, cellIndex) => (
                    <td
                      key={cellIndex}
                      className={
                        cellIndex === row.length - 1
                          ? "stat-tabular px-4 py-2 text-right"
                          : "px-4 py-2"
                      }
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
