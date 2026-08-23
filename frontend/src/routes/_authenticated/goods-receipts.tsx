import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Loader2, PackageCheck, Plus, ShieldOff, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import {
  GRN_STATUS_LABELS,
  formatDate,
  formatMoney,
  formatQuantity,
  statusTone,
  type GoodsReceipt,
  type GoodsReceiptLine,
  type InventoryItem,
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

export const Route = createFileRoute("/_authenticated/goods-receipts")({
  head: () => ({
    meta: [
      { title: "Goods Receiving — Synexus RMS" },
      {
        name: "description",
        content:
          "Receive supplier deliveries with accepted and rejected quantities, batches and expiry, posting straight into the stock ledger.",
      },
      { property: "og:title", content: "Goods Receiving — Synexus RMS" },
      {
        property: "og:description",
        content: "Record deliveries and post them into stock.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: GoodsReceiptsPage,
});

interface DraftLine {
  item_id: string;
  accepted_quantity: string;
  rejected_quantity: string;
  unit_price: string;
  batch_number: string;
  expiry_date: string;
}

const EMPTY_LINE: DraftLine = {
  item_id: "",
  accepted_quantity: "0",
  rejected_quantity: "0",
  unit_price: "0",
  batch_number: "",
  expiry_date: "",
};

function GoodsReceiptsPage() {
  const { can, isAdmin, company, profile, branches, user } = useAuth();
  const queryClient = useQueryClient();
  const [detailsFor, setDetailsFor] = useState<GoodsReceipt | null>(null);

  const canView = isAdmin || can("grn.view");
  const canCreate = isAdmin || can("grn.create");
  const branchId = profile?.default_branch_id ?? branches[0]?.id ?? null;

  const receiptsQuery = useQuery({
    queryKey: ["goods-receipts"],
    queryFn: async (): Promise<GoodsReceipt[]> => {
      const { data, error } = await supabase
        .from("goods_receipts")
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
    queryKey: ["goods-receipt-lines", detailsFor?.id],
    queryFn: async (): Promise<GoodsReceiptLine[]> => {
      const { data, error } = await supabase
        .from("goods_receipt_lines")
        .select("*")
        .eq("goods_receipt_id", detailsFor!.id)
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

  const createReceipt = useMutation({
    mutationFn: async (input: {
      supplier_id: string;
      receipt_date: string;
      notes: string | null;
      lines: DraftLine[];
    }) => {
      if (!company?.id) throw new Error("No company context");
      if (!branchId) throw new Error("No branch assigned to your profile");

      const { data: receipt, error: receiptError } = await supabase
        .from("goods_receipts")
        .insert({
          company_id: company.id,
          branch_id: branchId,
          supplier_id: input.supplier_id,
          grn_number: "",
          receipt_date: input.receipt_date,
          notes: input.notes,
          received_by: user?.id ?? null,
        })
        .select("id")
        .single();
      if (receiptError) throw receiptError;

      const { error: lineError } = await supabase.from("goods_receipt_lines").insert(
        input.lines.map((line) => ({
          company_id: company.id,
          goods_receipt_id: receipt.id,
          item_id: line.item_id,
          accepted_quantity: Number(line.accepted_quantity) || 0,
          rejected_quantity: Number(line.rejected_quantity) || 0,
          unit_price: Number(line.unit_price) || 0,
          batch_number: line.batch_number.trim() || null,
          expiry_date: line.expiry_date || null,
        })),
      );
      if (lineError) throw lineError;
    },
    onSuccess: () => {
      toast.success("Receipt saved as draft");
      void queryClient.invalidateQueries({ queryKey: ["goods-receipts"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const postReceipt = useMutation({
    mutationFn: async (id: string) => {
      // Verify not already posted and that we won't over-receive against linked PO
      const { data: grnRows, error: grnErr } = await supabase.from('goods_receipts').select('*').eq('id', id).single();
      if (grnErr) throw grnErr;
      if (!grnRows) throw new Error('Receipt not found');
      if (grnRows.status === 'POSTED') throw new Error('Receipt is already posted');

      if (grnRows.purchase_order_id) {
        // Fetch GRN lines and PO lines
        const [{ data: grnLines, error: gErr }, { data: poLines, error: pErr }] = await Promise.all([
          supabase.from('goods_receipt_lines').select('*').eq('goods_receipt_id', id),
          supabase.from('purchase_order_lines').select('*').eq('purchase_order_id', grnRows.purchase_order_id),
        ]);
        if (gErr) throw gErr;
        if (pErr) throw pErr;
        const poMap = new Map((poLines ?? []).map((pl: any) => [pl.item_id, pl]));
        for (const line of (grnLines ?? [])) {
          const poLine = poMap.get(line.item_id);
          if (!poLine) continue; // not on PO
          const remaining = Number(poLine.quantity) - Number(poLine.received_quantity || 0);
          if (Number(line.accepted_quantity || 0) > remaining) {
            throw new Error(`Accepted quantity for item exceeds remaining quantity on PO (item ${line.item_id})`);
          }
        }
      }

      const { error } = await supabase
        .from('goods_receipts')
        .update({ status: 'POSTED' as const, posted_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('Posted to stock');
      void queryClient.invalidateQueries({ queryKey: ['goods-receipts'] });
      void queryClient.invalidateQueries({ queryKey: ['stock-on-hand'] });
      void queryClient.invalidateQueries({ queryKey: ['stock-ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view goods receipts"
        body="Your roles don't include the grn.view permission."
      />
    );
  }

  const receipts = receiptsQuery.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={PackageCheck}
        title="Goods Receiving"
        subtitle="Accepted quantities post into the stock ledger the moment a receipt is posted."
        action={
          canCreate ? (
            <ReceiptDialog
              suppliers={suppliersQuery.data ?? []}
              items={itemsQuery.data ?? []}
              pending={createReceipt.isPending}
              onSubmit={(payload) => createReceipt.mutate(payload)}
            />
          ) : undefined
        }
      />

      {receiptsQuery.isLoading ? (
        <div className="surface-card space-y-3 p-5">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : receiptsQuery.isError ? (
        <EmptyState
          icon={ShieldOff}
          title="Couldn't load receipts"
          body={(receiptsQuery.error as Error).message}
        />
      ) : receipts.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No receipts yet"
          body="Record a delivery to move supplier goods into your branch stock."
        />
      ) : (
        <div className="surface-card overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>GRN</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead className="hidden md:table-cell">Received</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {receipts.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => setDetailsFor(row)}
                >
                  <TableCell className="font-medium">{row.grn_number}</TableCell>
                  <TableCell className="text-sm">
                    {supplierName.get(row.supplier_id) ?? "—"}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {formatDate(row.receipt_date)}
                  </TableCell>
                  <TableCell>
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                        statusTone(row.status),
                      )}
                    >
                      {GRN_STATUS_LABELS[row.status]}
                    </span>
                  </TableCell>
                  <TableCell
                    className="text-right"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {row.status === "DRAFT" && canCreate && (
                      <Button
                        size="sm"
                        disabled={postReceipt.isPending}
                        onClick={() => postReceipt.mutate(row.id)}
                      >
                        {postReceipt.isPending ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <PackageCheck className="size-3.5" />
                        )}
                        Post
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={Boolean(detailsFor)} onOpenChange={(open) => !open && setDetailsFor(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{detailsFor?.grn_number}</DialogTitle>
            <DialogDescription>
              {detailsFor ? supplierName.get(detailsFor.supplier_id) ?? "Supplier" : ""} ·{" "}
              {detailsFor ? GRN_STATUS_LABELS[detailsFor.status] : ""}
            </DialogDescription>
          </DialogHeader>
          {linesQuery.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Accepted</TableHead>
                  <TableHead className="text-right">Rejected</TableHead>
                  <TableHead className="text-right">Unit price</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(linesQuery.data ?? []).map((line) => (
                  <TableRow key={line.id}>
                    <TableCell className="text-sm">
                      <p>{itemName.get(line.item_id) ?? "Item"}</p>
                      {line.batch_number && (
                        <p className="text-xs text-muted-foreground">
                          Batch {line.batch_number}
                          {line.expiry_date ? ` · exp ${formatDate(line.expiry_date)}` : ""}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="stat-tabular text-right text-sm">
                      {formatQuantity(line.accepted_quantity)}
                    </TableCell>
                    <TableCell className="stat-tabular text-right text-sm">
                      {formatQuantity(line.rejected_quantity)}
                    </TableCell>
                    <TableCell className="stat-tabular text-right text-sm">
                      {formatMoney(line.unit_price)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ReceiptDialog({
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
    receipt_date: string;
    notes: string | null;
    lines: DraftLine[];
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [supplierId, setSupplierId] = useState("");
  const [receiptDate, setReceiptDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([{ ...EMPTY_LINE }]);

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
          New receipt
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Receive goods</DialogTitle>
          <DialogDescription>
            Saved as a draft first — posting is what writes the stock ledger.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!supplierId) {
              toast.error("Select a supplier");
              return;
            }
            const valid = lines.filter(
              (line) => line.item_id && Number(line.accepted_quantity) >= 0,
            );
            if (valid.length === 0) {
              toast.error("Add at least one item line");
              return;
            }
            onSubmit({
              supplier_id: supplierId,
              receipt_date: receiptDate,
              notes: notes.trim() || null,
              lines: valid,
            });
            setOpen(false);
            setSupplierId("");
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
              <Label htmlFor="grn-date">Receipt date</Label>
              <Input
                id="grn-date"
                type="date"
                value={receiptDate}
                onChange={(event) => setReceiptDate(event.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-3">
            <Label>Lines</Label>
            {lines.map((line, index) => (
              <div key={index} className="space-y-2 rounded-lg border border-border p-3">
                <div className="grid gap-2 sm:grid-cols-[1fr_40px]">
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
                <div className="grid gap-2 sm:grid-cols-3">
                  <Input
                    type="number"
                    step="0.001"
                    min="0"
                    value={line.accepted_quantity}
                    onChange={(event) =>
                      updateLine(index, { accepted_quantity: event.target.value })
                    }
                    aria-label={`Accepted quantity line ${index + 1}`}
                    placeholder="Accepted"
                  />
                  <Input
                    type="number"
                    step="0.001"
                    min="0"
                    value={line.rejected_quantity}
                    onChange={(event) =>
                      updateLine(index, { rejected_quantity: event.target.value })
                    }
                    aria-label={`Rejected quantity line ${index + 1}`}
                    placeholder="Rejected"
                  />
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={line.unit_price}
                    onChange={(event) => updateLine(index, { unit_price: event.target.value })}
                    aria-label={`Unit price line ${index + 1}`}
                    placeholder="Unit price"
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    value={line.batch_number}
                    onChange={(event) => updateLine(index, { batch_number: event.target.value })}
                    aria-label={`Batch number line ${index + 1}`}
                    placeholder="Batch (optional)"
                    maxLength={60}
                  />
                  <Input
                    type="date"
                    value={line.expiry_date}
                    onChange={(event) => updateLine(index, { expiry_date: event.target.value })}
                    aria-label={`Expiry date line ${index + 1}`}
                  />
                </div>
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
            <Label htmlFor="grn-notes">Notes</Label>
            <Textarea
              id="grn-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={2}
              maxLength={500}
            />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Save draft receipt
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
