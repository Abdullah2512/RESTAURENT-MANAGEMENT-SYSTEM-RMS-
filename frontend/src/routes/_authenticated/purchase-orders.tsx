import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Loader2,
  Plus,
  Send,
  ShieldOff,
  ShoppingCart,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import {
  PO_STATUS_LABELS,
  formatDate,
  formatMoney,
  formatQuantity,
  statusTone,
  type InventoryItem,
  type PoStatus,
  type PurchaseOrder,
  type PurchaseOrderLine,
  type Supplier,
} from "@/lib/inventory";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/purchase-orders")({
  head: () => ({
    meta: [
      { title: "Purchase Orders — Synexus RMS" },
      {
        name: "description",
        content:
          "Raise, submit and approve restaurant purchase orders with per-line quantities, pricing and tax.",
      },
      { property: "og:title", content: "Purchase Orders — Synexus RMS" },
      {
        property: "og:description",
        content: "Procurement workflow from draft to approved purchase order.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PurchaseOrdersPage,
});

interface DraftLine {
  item_id: string;
  quantity: string;
  unit_price: string;
  tax_percent: string;
}

const EMPTY_LINE: DraftLine = { item_id: "", quantity: "1", unit_price: "0", tax_percent: "0" };

function PurchaseOrdersPage() {
  const { can, isAdmin, company, profile, branches, user } = useAuth();
  const queryClient = useQueryClient();
  const [detailsFor, setDetailsFor] = useState<PurchaseOrder | null>(null);

  const canView = isAdmin || can("purchase_order.view");
  const canCreate = isAdmin || can("purchase_order.create");
  const canApprove = isAdmin || can("purchase_order.approve");
  const branchId = profile?.default_branch_id ?? branches[0]?.id ?? null;

  const ordersQuery = useQuery({
    queryKey: ["purchase-orders"],
    queryFn: async (): Promise<PurchaseOrder[]> => {
      const { data, error } = await supabase
        .from("purchase_orders")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const suppliersQuery = useQuery({
    queryKey: ["suppliers"],
    queryFn: async (): Promise<Supplier[]> => {
      const { data, error } = await supabase
        .from("suppliers")
        .select("*")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const itemsQuery = useQuery({
    queryKey: ["inventory-items"],
    queryFn: async (): Promise<InventoryItem[]> => {
      const { data, error } = await supabase
        .from("inventory_items")
        .select("*")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const linesQuery = useQuery({
    queryKey: ["purchase-order-lines", detailsFor?.id],
    queryFn: async (): Promise<PurchaseOrderLine[]> => {
      const { data, error } = await supabase
        .from("purchase_order_lines")
        .select("*")
        .eq("purchase_order_id", detailsFor!.id)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
    enabled: Boolean(detailsFor?.id),
  });

  const supplierName = useMemo(
    () => new Map((suppliersQuery.data ?? []).map((row) => [row.id, row.name])),
    [suppliersQuery.data],
  );
  const itemName = useMemo(
    () => new Map((itemsQuery.data ?? []).map((row) => [row.id, row.name])),
    [itemsQuery.data],
  );

  const createOrder = useMutation({
    mutationFn: async (input: {
      supplier_id: string;
      expected_date: string | null;
      notes: string | null;
      lines: DraftLine[];
    }) => {
      if (!company?.id) throw new Error("No company context");
      if (!branchId) throw new Error("No branch assigned to your profile");

      const { data: order, error: orderError } = await supabase
        .from("purchase_orders")
        .insert({
          company_id: company.id,
          branch_id: branchId,
          supplier_id: input.supplier_id,
          po_number: "",
          expected_date: input.expected_date,
          notes: input.notes,
          created_by: user?.id ?? null,
        })
        .select("id")
        .single();
      if (orderError) throw orderError;

      const { error: lineError } = await supabase.from("purchase_order_lines").insert(
        input.lines.map((line) => ({
          company_id: company.id,
          purchase_order_id: order.id,
          item_id: line.item_id,
          quantity: Number(line.quantity) || 0,
          unit_price: Number(line.unit_price) || 0,
          tax_percent: Number(line.tax_percent) || 0,
        })),
      );
      if (lineError) throw lineError;
    },
    onSuccess: () => {
      toast.success("Purchase order created");
      void queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: PoStatus }) => {
      const approval =
        status === "APPROVED"
          ? { approved_by: user?.id ?? null, approved_at: new Date().toISOString() }
          : {};
      const { error } = await supabase
        .from("purchase_orders")
        .update({ status, ...approval })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Purchase order updated");
      void queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deletePo = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('purchase_orders').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('Purchase order deleted');
      void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to delete purchase order'),
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view purchase orders"
        body="Your roles don't include the purchase_order.view permission."
      />
    );
  }

  const orders = ordersQuery.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={ShoppingCart}
        title="Purchase Orders"
        subtitle="Draft, submit and approve orders before goods are received into stock."
        action={
          canCreate ? (
            <PurchaseOrderDialog
              suppliers={suppliersQuery.data ?? []}
              items={itemsQuery.data ?? []}
              pending={createOrder.isPending}
              onSubmit={(payload) => createOrder.mutate(payload)}
            />
          ) : undefined
        }
      />

      {ordersQuery.isLoading ? (
        <div className="surface-card space-y-3 p-5">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : ordersQuery.isError ? (
        <EmptyState
          icon={ShieldOff}
          title="Couldn't load purchase orders"
          body={(ordersQuery.error as Error).message}
        />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="No purchase orders yet"
          body="Create a purchase order to send an approved buying request to a supplier."
        />
      ) : (
        <div className="surface-card overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PO</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead className="hidden md:table-cell">Expected</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => setDetailsFor(row)}
                >
                  <TableCell>
                    <p className="font-medium">{row.po_number}</p>
                    <p className="text-xs text-muted-foreground">{formatDate(row.order_date)}</p>
                  </TableCell>
                  <TableCell className="text-sm">
                    {supplierName.get(row.supplier_id) ?? "—"}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {formatDate(row.expected_date)}
                  </TableCell>
                  <TableCell>
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                        statusTone(row.status),
                      )}
                    >
                      {PO_STATUS_LABELS[row.status]}
                    </span>
                  </TableCell>
                  <TableCell className="stat-tabular text-right text-sm">
                    {formatMoney(row.total_amount)}
                  </TableCell>
                  <TableCell
                    className="text-right"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="flex justify-end gap-1.5">
                      {row.status === "DRAFT" && canCreate && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setStatus.mutate({ id: row.id, status: "SUBMITTED" })}
                          >
                            <Send className="size-3.5" />
                            Submit
                          </Button>
                          <Button size="sm" variant="destructive" onClick={() => {
                            if (!confirm(`Delete ${row.po_number}? This will remove the PO and its lines.`)) return;
                            void deletePo.mutate(row.id);
                          }}>
                            <Trash2 className="size-3.5" />
                          </Button>
                        </>
                      )}
                      {row.status === "SUBMITTED" && canApprove && (
                        <Button
                          size="sm"
                          onClick={() => setStatus.mutate({ id: row.id, status: "APPROVED" })}
                        >
                          <CheckCircle2 className="size-3.5" />
                          Approve
                        </Button>
                      )}
                      {(row.status === "DRAFT" || row.status === "SUBMITTED") && canApprove && (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Cancel ${row.po_number}`}
                          onClick={() => setStatus.mutate({ id: row.id, status: "CANCELLED" })}
                        >
                          <XCircle className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={Boolean(detailsFor)} onOpenChange={(open) => !open && setDetailsFor(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{detailsFor?.po_number}</DialogTitle>
            <DialogDescription>
              {detailsFor ? supplierName.get(detailsFor.supplier_id) ?? "Supplier" : ""} ·{" "}
              {detailsFor ? PO_STATUS_LABELS[detailsFor.status] : ""}
            </DialogDescription>
          </DialogHeader>
          {linesQuery.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Received</TableHead>
                  <TableHead className="text-right">Line total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(linesQuery.data ?? []).map((line) => (
                  <TableRow key={line.id}>
                    <TableCell className="text-sm">
                      {itemName.get(line.item_id) ?? "Item"}
                    </TableCell>
                    <TableCell className="stat-tabular text-right text-sm">
                      {formatQuantity(line.quantity)}
                    </TableCell>
                    <TableCell className="stat-tabular text-right text-sm">
                      {formatQuantity(line.received_quantity)}
                    </TableCell>
                    <TableCell className="stat-tabular text-right text-sm">
                      {formatMoney(line.line_total)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {detailsFor?.notes && (
            <p className="text-sm text-muted-foreground">{detailsFor.notes}</p>
          )}
          <div className="flex justify-between border-t border-border pt-3 text-sm">
            <span className="text-muted-foreground">Total</span>
            <span className="stat-tabular font-display font-bold">
              {formatMoney(detailsFor?.total_amount)}
            </span>
          </div>
          <div className="flex gap-2 justify-end pt-3">
            {/* Create GRN from this PO */}
            {detailsFor && (isAdmin || can("grn.create")) && (
              <Button size="sm" onClick={async () => {
                try {
                  // Fetch remaining lines for this PO
                  const { data: poLines, error: plErr } = await supabase
                    .from('purchase_order_lines')
                    .select('*')
                    .eq('purchase_order_id', detailsFor.id);
                  if (plErr) throw plErr;
                  const linesToReceive = (poLines ?? []).map((l: any) => ({
                    item_id: l.item_id,
                    accepted_quantity: Math.max(0, Number(l.quantity) - Number(l.received_quantity || 0)),
                    rejected_quantity: 0,
                    unit_price: Number(l.unit_price) || 0,
                    batch_number: null,
                    expiry_date: null,
                  })).filter((l: any) => l.accepted_quantity > 0);
                  if (linesToReceive.length === 0) {
                    toast.error('Nothing left to receive on this PO');
                    return;
                  }
                  const { data: receipt, error: rErr } = await supabase
                    .from('goods_receipts')
                    .insert({
                      company_id: detailsFor.company_id,
                      branch_id: detailsFor.branch_id,
                      supplier_id: detailsFor.supplier_id,
                      purchase_order_id: detailsFor.id,
                      grn_number: '',
                      receipt_date: new Date().toISOString().slice(0,10),
                      notes: `Created from PO ${detailsFor.po_number}`,
                      received_by: user?.id ?? null,
                    })
                    .select('id')
                    .single();
                  if (rErr) throw rErr;
                  const { error: lInsErr } = await supabase.from('goods_receipt_lines').insert(
                    linesToReceive.map((ln: any) => ({
                      company_id: detailsFor.company_id,
                      goods_receipt_id: receipt.id,
                      item_id: ln.item_id,
                      accepted_quantity: ln.accepted_quantity,
                      rejected_quantity: ln.rejected_quantity,
                      unit_price: ln.unit_price,
                      batch_number: null,
                      expiry_date: null,
                    }))
                  );
                  if (lInsErr) throw lInsErr;
                  toast.success('Receipt created from PO');
                  void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
                  void queryClient.invalidateQueries({ queryKey: ['goods-receipts'] });
                } catch (e: any) {
                  toast.error(e?.message || 'Failed to create receipt from PO');
                }
              }}>
                <Send className="size-3.5" />
                Create GRN
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PurchaseOrderDialog({
  suppliers,
  items,
  pending,
  onSubmit,
}: {
  suppliers: Supplier[];
  items: InventoryItem[];
  pending: boolean;
  onSubmit: (payload: {
    supplier_id: string;
    expected_date: string | null;
    notes: string | null;
    lines: DraftLine[];
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [supplierId, setSupplierId] = useState("");
  const [expected, setExpected] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([{ ...EMPTY_LINE }]);

  const total = lines.reduce((sum, line) => {
    const base = (Number(line.quantity) || 0) * (Number(line.unit_price) || 0);
    return sum + base + (base * (Number(line.tax_percent) || 0)) / 100;
  }, 0);

  function updateLine(index: number, patch: Partial<DraftLine>) {
    setLines((previous) =>
      previous.map((line, cursor) => (cursor === index ? { ...line, ...patch } : line)),
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          New order
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New purchase order</DialogTitle>
          <DialogDescription>
            Orders start as drafts; totals recalculate from lines automatically.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!supplierId) {
              toast.error("Select a supplier");
              return;
            }
            const valid = lines.filter((line) => line.item_id && Number(line.quantity) > 0);
            if (valid.length === 0) {
              toast.error("Add at least one line with an item and quantity");
              return;
            }
            onSubmit({
              supplier_id: supplierId,
              expected_date: expected || null,
              notes: notes.trim() || null,
              lines: valid,
            });
            setOpen(false);
            setSupplierId("");
            setExpected("");
            setNotes("");
            setLines([{ ...EMPTY_LINE }]);
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Supplier</Label>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger aria-label="Supplier">
                  <SelectValue placeholder="Select supplier" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="po-expected">Expected date</Label>
              <Input
                id="po-expected"
                type="date"
                value={expected}
                onChange={(event) => setExpected(event.target.value)}
              />
            </div>
          </div>

          <div className="space-y-3">
            <Label>Lines</Label>
            {lines.map((line, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[1fr_80px_100px_80px_40px]">
                <Select
                  value={line.item_id}
                  onValueChange={(value) => updateLine(index, { item_id: value })}
                >
                  <SelectTrigger aria-label={`Item for line ${index + 1}`}>
                    <SelectValue placeholder="Select item" />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={line.quantity}
                  onChange={(event) => updateLine(index, { quantity: event.target.value })}
                  aria-label={`Quantity for line ${index + 1}`}
                  placeholder="Qty"
                />
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={line.unit_price}
                  onChange={(event) => updateLine(index, { unit_price: event.target.value })}
                  aria-label={`Unit price for line ${index + 1}`}
                  placeholder="Price"
                />
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={line.tax_percent}
                  onChange={(event) => updateLine(index, { tax_percent: event.target.value })}
                  aria-label={`Tax percent for line ${index + 1}`}
                  placeholder="Tax %"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove line ${index + 1}`}
                  disabled={lines.length === 1}
                  onClick={() =>
                    setLines((previous) => previous.filter((_, cursor) => cursor !== index))
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLines((previous) => [...previous, { ...EMPTY_LINE }])}
            >
              <Plus className="size-4" />
              Add line
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="po-notes">Notes</Label>
            <Textarea
              id="po-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={2}
              maxLength={500}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg bg-secondary/60 px-4 py-3 text-sm">
            <span className="text-muted-foreground">Estimated total</span>
            <span className="stat-tabular font-display font-bold">{formatMoney(total)}</span>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Create draft order
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
