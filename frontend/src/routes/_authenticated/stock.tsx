import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Boxes, Search, ShieldOff } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import {
  formatDate,
  formatMoney,
  formatQuantity,
  type InventoryItem,
  type StockLedgerRow,
  type StockOnHand,
} from "@/lib/inventory";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/stock")({
  head: () => ({
    meta: [
      { title: "Stock Levels — Synexus RMS" },
      {
        name: "description",
        content:
          "Live stock on hand per branch with average cost, reorder alerts and the immutable stock movement ledger.",
      },
      { property: "og:title", content: "Stock Levels — Synexus RMS" },
      {
        property: "og:description",
        content: "Branch stock balances and every movement behind them.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StockPage,
});

function StockPage() {
  const { can, isAdmin, branches } = useAuth();
  const [search, setSearch] = useState("");

  const canView = isAdmin || can("stock_on_hand.view");

  const stockQuery = useQuery({
    queryKey: ["stock-on-hand"],
    queryFn: async (): Promise<StockOnHand[]> => {
      const { data, error } = await supabase.from("stock_on_hand").select("*");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const itemsQuery = useQuery({
    queryKey: ["inventory-items"],
    queryFn: async (): Promise<InventoryItem[]> => {
      const { data, error } = await supabase.from("inventory_items").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const ledgerQuery = useQuery({
    queryKey: ["stock-ledger"],
    queryFn: async (): Promise<StockLedgerRow[]> => {
      const { data, error } = await supabase
        .from("stock_ledger")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const items = useMemo(
    () => new Map((itemsQuery.data ?? []).map((row) => [row.id, row])),
    [itemsQuery.data],
  );
  const branchName = useMemo(
    () => new Map(branches.map((row) => [row.id, row.name])),
    [branches],
  );

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (stockQuery.data ?? [])
      .map((row) => ({ row, item: items.get(row.item_id) }))
      .filter(({ item }) => (term ? (item?.name ?? "").toLowerCase().includes(term) : true))
      .sort((a, b) => (a.item?.name ?? "").localeCompare(b.item?.name ?? ""));
  }, [stockQuery.data, items, search]);

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view stock"
        body="Your roles don't include the stock_on_hand.view permission."
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={Boxes}
        title="Stock Levels"
        subtitle="Balances are derived from posted receipts, wastage and transfers — never edited by hand."
      />

      <Tabs defaultValue="on-hand">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="on-hand">On hand</TabsTrigger>
          <TabsTrigger value="ledger">Movement ledger</TabsTrigger>
        </TabsList>

        <TabsContent value="on-hand" className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search item"
              className="pl-9"
              maxLength={120}
              aria-label="Search stock"
            />
          </div>

          {stockQuery.isLoading ? (
            <div className="surface-card space-y-3 p-5">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="No stock recorded yet"
              body="Post a goods receipt and balances will appear here instantly."
            />
          ) : (
            <div className="surface-card overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="hidden md:table-cell">Branch</TableHead>
                    <TableHead className="text-right">Quantity</TableHead>
                    <TableHead className="text-right">Avg. cost</TableHead>
                    <TableHead className="text-right">Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map(({ row, item }) => {
                    const low =
                      item != null && Number(row.quantity) <= Number(item.reorder_level);
                    return (
                      <TableRow key={row.id}>
                        <TableCell>
                          <p className="font-medium">{item?.name ?? "Item"}</p>
                          <p className="text-xs text-muted-foreground">{item?.code}</p>
                          {low && (
                            <Badge
                              variant="outline"
                              className="mt-1 gap-1 border-warning/30 bg-warning/15 text-warning"
                            >
                              <AlertTriangle className="size-3" />
                              At or below reorder level
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                          {branchName.get(row.branch_id) ?? "—"}
                        </TableCell>
                        <TableCell className="stat-tabular text-right text-sm font-medium">
                          {formatQuantity(row.quantity)}
                        </TableCell>
                        <TableCell className="stat-tabular text-right text-sm">
                          {formatMoney(row.average_cost)}
                        </TableCell>
                        <TableCell className="stat-tabular text-right text-sm">
                          {formatMoney(Number(row.quantity) * Number(row.average_cost))}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="ledger">
          {ledgerQuery.isLoading ? (
            <div className="surface-card space-y-3 p-5">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : (ledgerQuery.data ?? []).length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="No movements yet"
              body="Every posted receipt, wastage entry and transfer lands here as an immutable row."
            />
          ) : (
            <div className="surface-card overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Item</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead className="text-right">In / Out</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(ledgerQuery.data ?? []).map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(row.created_at)}
                      </TableCell>
                      <TableCell className="text-sm">
                        {items.get(row.item_id)?.name ?? "Item"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <p>{row.source_type}</p>
                        <p>{row.reference}</p>
                      </TableCell>
                      <TableCell
                        className={
                          row.direction === "IN"
                            ? "stat-tabular text-right text-sm text-success"
                            : "stat-tabular text-right text-sm text-destructive"
                        }
                      >
                        {row.direction === "IN" ? "+" : "−"}
                        {formatQuantity(row.quantity)}
                      </TableCell>
                      <TableCell className="stat-tabular text-right text-sm">
                        {formatQuantity(row.balance_after)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
