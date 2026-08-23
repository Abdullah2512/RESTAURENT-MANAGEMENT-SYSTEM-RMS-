import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Building2,
  ChefHat,
  CircleDollarSign,
  ClipboardCheck,
  Percent,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";

import { StatCard } from "@/components/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/inventory";
import { ROLE_LABELS, useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Synexus RMS" },
      {
        name: "description",
        content:
          "Live operational overview of sales, orders, food cost, inventory alerts and kitchen status across your branches.",
      },
      { property: "og:title", content: "Dashboard — Synexus RMS" },
      {
        property: "og:description",
        content: "Operational overview across sales, cost, inventory and kitchen.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DashboardPage,
});

interface TodayMetrics {
  sales: number;
  orders: number;
  openOrders: number;
  activeKitchenItems: number;
  lowStock: number;
  pendingApprovals: number;
  foodCost: number;
  foodCostPercent: number | null;
  costedLines: number;
  expenses: number;
  pendingExpenses: number;
}

function DashboardPage() {
  const { profile, company, branches, roles, permissions, loading, isAdmin } = useAuth();

  const activeBranches = branches.filter((branch) => branch.is_active).length;
  const symbol = company?.currency_code ?? "Rs";

  const metricsQuery = useQuery({
    queryKey: ["dashboard-metrics"],
    refetchInterval: 60_000,
    queryFn: async (): Promise<TodayMetrics> => {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const since = startOfDay.toISOString();
      const today = new Date(startOfDay.getTime() - startOfDay.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10);

      const [
        orders,
        kitchenItems,
        stock,
        items,
        pos,
        wastage,
        soldLines,
        recipes,
        recipeLines,
        expenses,
      ] = await Promise.all([
        supabase.from("orders").select("status,total_amount,paid_amount").gte("created_at", since),
        supabase.from("order_items").select("id").in("status", ["NEW", "PREPARING"]),
        supabase.from("stock_on_hand").select("item_id,quantity,average_cost"),
        supabase.from("inventory_items").select("id,reorder_level,standard_cost").eq("is_active", true),
        supabase.from("purchase_orders").select("id").eq("status", "SUBMITTED"),
        supabase.from("wastage_entries").select("id").eq("status", "PENDING"),
        supabase
          .from("order_items")
          .select("menu_item_id,quantity,unit_price,status")
          .gte("created_at", since)
          .neq("status", "VOID"),
        supabase.from("recipes").select("id,menu_item_id,yield_quantity").eq("is_active", true),
        supabase.from("recipe_lines").select("recipe_id,item_id,quantity,loss_percent"),
        supabase.from("expenses").select("amount,status").eq("expense_date", today),
      ]);

      const todayOrders = orders.data ?? [];
      const stockRows = stock.data ?? [];
      const stockMap = new Map(stockRows.map((row) => [row.item_id, Number(row.quantity)]));
      const costMap = new Map(stockRows.map((row) => [row.item_id, Number(row.average_cost)]));
      const inventory = items.data ?? [];
      for (const item of inventory) {
        if (!costMap.get(item.id)) costMap.set(item.id, Number(item.standard_cost));
      }
      const lowStock = inventory.filter((item) => {
        const level = Number(item.reorder_level);
        if (level <= 0) return false;
        return (stockMap.get(item.id) ?? 0) <= level;
      }).length;

      // Ingredient cost of one unit of each menu item, from its active recipe.
      const linesByRecipe = new Map<string, { item_id: string; quantity: number; loss: number }[]>();
      for (const line of recipeLines.data ?? []) {
        const list = linesByRecipe.get(line.recipe_id) ?? [];
        list.push({
          item_id: line.item_id,
          quantity: Number(line.quantity),
          loss: Number(line.loss_percent),
        });
        linesByRecipe.set(line.recipe_id, list);
      }
      const unitCostByMenuItem = new Map<string, number>();
      for (const recipe of recipes.data ?? []) {
        if (!recipe.menu_item_id) continue;
        const yieldQty = Number(recipe.yield_quantity) || 1;
        const cost = (linesByRecipe.get(recipe.id) ?? []).reduce(
          (sum, line) =>
            sum + line.quantity * (1 + line.loss / 100) * (costMap.get(line.item_id) ?? 0),
          0,
        );
        unitCostByMenuItem.set(recipe.menu_item_id, cost / yieldQty);
      }

      let foodCost = 0;
      let costedRevenue = 0;
      let costedLines = 0;
      for (const line of soldLines.data ?? []) {
        if (!line.menu_item_id) continue;
        const unitCost = unitCostByMenuItem.get(line.menu_item_id);
        if (unitCost === undefined) continue;
        const qty = Number(line.quantity);
        foodCost += unitCost * qty;
        costedRevenue += Number(line.unit_price) * qty;
        costedLines += 1;
      }

      const expenseRows = expenses.data ?? [];

      return {
        sales: todayOrders
          .filter((order) => order.status === "PAID")
          .reduce((total, order) => total + Number(order.paid_amount), 0),
        orders: todayOrders.length,
        openOrders: todayOrders.filter(
          (order) => order.status !== "PAID" && order.status !== "VOID",
        ).length,
        activeKitchenItems: (kitchenItems.data ?? []).length,
        lowStock,
        pendingApprovals: (pos.data ?? []).length + (wastage.data ?? []).length,
        foodCost,
        foodCostPercent: costedRevenue > 0 ? (foodCost / costedRevenue) * 100 : null,
        costedLines,
        expenses: expenseRows
          .filter((row) => row.status === "APPROVED")
          .reduce((total, row) => total + Number(row.amount), 0),
        pendingExpenses: expenseRows.filter((row) => row.status === "PENDING").length,
      };
    },
  });


  const metrics = metricsQuery.data;
  const metricsLoading = metricsQuery.isLoading;

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="animate-rise">
        <p className="text-sm text-muted-foreground">
          {company?.name ?? "Your restaurant"}
        </p>
        <h1 className="mt-1 font-display text-3xl font-extrabold sm:text-4xl">
          {greeting()}, {profile?.full_name?.split(" ")[0] || "there"}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Sales, kitchen load, stock alerts and approvals are computed live from posted
          transactions — nothing here is a placeholder number.
        </p>
      </header>


      {roles.length === 0 && !loading && (
        <div className="surface-card flex flex-wrap items-center gap-4 border-warning/40 bg-warning/8 p-5">
          <AlertTriangle className="size-5 shrink-0 text-warning" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">You don't have a role yet</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              An Owner or Administrator must assign you a role before any module becomes
              available.
            </p>
          </div>
        </div>
      )}

      <section aria-labelledby="today-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="today-heading" className="font-display text-lg font-bold">
            Today
          </h2>
          <Badge variant="outline" className="text-muted-foreground">
            Live · refreshes every minute
          </Badge>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Today's Sales"
            icon={CircleDollarSign}
            value={formatMoney(metrics?.sales ?? 0, symbol)}
            hint="Settled payments since midnight"
            loading={metricsLoading}
            tone="success"
          />
          <StatCard
            label="Orders"
            icon={ShoppingBag}
            value={metrics?.orders ?? 0}
            hint={`${metrics?.openOrders ?? 0} still open`}
            loading={metricsLoading}
            tone="primary"
          />
          <StatCard
            label="Average Ticket"
            icon={TrendingUp}
            value={formatMoney(
              metrics && metrics.orders > 0 ? metrics.sales / metrics.orders : 0,
              symbol,
            )}
            hint="Sales divided by orders today"
            loading={metricsLoading}
          />
          <StatCard
            label="Kitchen Load"
            icon={ChefHat}
            value={metrics?.activeKitchenItems ?? 0}
            hint="Lines still to prepare"
            loading={metricsLoading}
            tone="warning"
          />
          <StatCard
            label="Inventory Alerts"
            icon={AlertTriangle}
            value={metrics?.lowStock ?? 0}
            hint="Items at or below reorder level"
            loading={metricsLoading}
            tone={metrics && metrics.lowStock > 0 ? "warning" : "default"}
          />
          <StatCard
            label="Pending Approvals"
            icon={ClipboardCheck}
            value={metrics?.pendingApprovals ?? 0}
            hint="Purchase orders and wastage awaiting sign-off"
            loading={metricsLoading}
          />
          <StatCard
            label="Food Cost %"
            icon={Percent}
            value={
              metrics?.foodCostPercent != null ? `${metrics.foodCostPercent.toFixed(1)}%` : "—"
            }
            hint={
              metrics?.foodCostPercent != null
                ? `${formatMoney(metrics.foodCost, symbol)} ingredient cost on ${metrics.costedLines} costed line${metrics.costedLines === 1 ? "" : "s"}`
                : "Add recipes to menu items to track cost"
            }
            loading={metricsLoading}
            tone={
              metrics?.foodCostPercent != null && metrics.foodCostPercent > 35
                ? "warning"
                : "default"
            }
          />
          <StatCard
            label="Expenses"
            icon={Receipt}
            value={formatMoney(metrics?.expenses ?? 0, symbol)}
            hint={
              metrics && metrics.pendingExpenses > 0
                ? `${metrics.pendingExpenses} awaiting approval`
                : "Approved expenses recorded today"
            }
            loading={metricsLoading}
            tone={metrics && metrics.expenses > 0 ? "warning" : "default"}
          />

        </div>

      </section>

      <section aria-labelledby="setup-heading" className="space-y-4">
        <h2 id="setup-heading" className="font-display text-lg font-bold">
          Your organisation
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Active Branches"
            icon={Building2}
            value={activeBranches}
            hint={activeBranches === 1 ? "Main branch" : `${branches.length} configured`}
            loading={loading}
            tone="primary"
          />
          <StatCard
            label="Your Roles"
            icon={ShieldCheck}
            value={roles.length}
            hint={roles.map((role) => ROLE_LABELS[role]).join(", ") || "None assigned"}
            loading={loading}
            tone="success"
          />
          <StatCard
            label="Permissions Granted"
            icon={Users}
            value={permissions.size}
            hint="Across all assigned roles"
            loading={loading}
          />
          <StatCard
            label="Currency"
            icon={Wallet}
            value={company?.currency_code ?? "—"}
            hint={company?.timezone ?? ""}
            loading={loading}
          />
        </div>
      </section>

      {isAdmin && (
        <section aria-labelledby="next-heading" className="surface-card space-y-4 p-6">
          <h2 id="next-heading" className="font-display text-lg font-bold">
            Recommended next steps
          </h2>
          <ul className="space-y-3 text-sm">
            <li className="flex flex-wrap items-center gap-3">
              <span className="flex size-6 items-center justify-center rounded-full bg-primary/12 text-xs font-bold text-primary">
                1
              </span>
              <span className="min-w-0 flex-1">Invite your team and assign operational roles.</span>
              <Button asChild size="sm" variant="outline">
                <Link to="/users">Manage users</Link>
              </Button>
            </li>
            <li className="flex flex-wrap items-center gap-3">
              <span className="flex size-6 items-center justify-center rounded-full bg-primary/12 text-xs font-bold text-primary">
                2
              </span>
              <span className="min-w-0 flex-1">
                Review what each role is permitted to do.
              </span>
              <Button asChild size="sm" variant="outline">
                <Link to="/roles">Roles &amp; permissions</Link>
              </Button>
            </li>
            <li className="flex flex-wrap items-center gap-3">
              <span className="flex size-6 items-center justify-center rounded-full bg-primary/12 text-xs font-bold text-primary">
                3
              </span>
              <span className="min-w-0 flex-1">
                Set currency, tax, service charge and invoice numbering.
              </span>
              <Button asChild size="sm" variant="outline">
                <Link to="/settings">Open settings</Link>
              </Button>
            </li>
          </ul>
        </section>
      )}
    </div>
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
