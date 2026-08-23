import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Plus, ShieldOff, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import {
  WASTAGE_REASONS,
  formatDate,
  formatQuantity,
  statusTone,
  type InventoryItem,
  type WastageEntry,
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
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/wastage")({
  head: () => ({
    meta: [
      { title: "Wastage — Synexus RMS" },
      {
        name: "description",
        content:
          "Record kitchen and storage wastage with reason codes, approve write-offs and post them straight to the stock ledger.",
      },
      { property: "og:title", content: "Wastage — Synexus RMS" },
      {
        property: "og:description",
        content: "Reason-coded wastage capture with approval and stock write-off.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WastagePage,
});

function WastagePage() {
  const { can, isAdmin, company, profile, branches, user } = useAuth();
  const queryClient = useQueryClient();

  const canView = isAdmin || can("wastage.view");
  const canReport = isAdmin || can("wastage.create");
  const canApprove = isAdmin || can("wastage.approve");
  const branchId = profile?.default_branch_id ?? branches[0]?.id ?? null;

  const itemsQuery = useQuery({
    queryKey: ["inventory-items", "wastage"],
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

  const entriesQuery = useQuery({
    queryKey: ["wastage-entries"],
    queryFn: async (): Promise<WastageEntry[]> => {
      const { data, error } = await supabase
        .from("wastage_entries")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const createEntry = useMutation({
    mutationFn: async (input: {
      item_id: string;
      quantity: number;
      reason: string;
      notes: string;
    }) => {
      if (!company?.id) throw new Error("No company context");
      if (!branchId) throw new Error("No branch assigned to your profile");
      const { error } = await supabase.from("wastage_entries").insert({
        company_id: company.id,
        branch_id: branchId,
        item_id: input.item_id,
        quantity: input.quantity,
        reason: input.reason,
        notes: input.notes || null,
        reported_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Wastage reported for approval");
      void queryClient.invalidateQueries({ queryKey: ["wastage-entries"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const decide = useMutation({
    mutationFn: async (input: { id: string; approve: boolean }) => {
      const { error } = await supabase
        .from("wastage_entries")
        .update({
          status: input.approve ? "APPROVED" : "REJECTED",
          approved_by: user?.id ?? null,
          approved_at: new Date().toISOString(),
        })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: (_data, variables) => {
      toast.success(
        variables.approve ? "Approved and written off stock" : "Wastage entry rejected",
      );
      void queryClient.invalidateQueries({ queryKey: ["wastage-entries"] });
      void queryClient.invalidateQueries({ queryKey: ["stock-on-hand"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view wastage"
        body="Your roles don't include the wastage.view permission."
      />
    );
  }

  const items = itemsQuery.data ?? [];
  const entries = entriesQuery.data ?? [];
  const itemName = (id: string) => items.find((item) => item.id === id)?.name ?? "Item";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        icon={Trash2}
        title="Wastage"
        subtitle="Approved wastage writes stock off immediately and lands in the movement ledger."
        action={
          canReport ? (
            <WastageDialog
              items={items}
              pending={createEntry.isPending}
              onSubmit={(payload) => createEntry.mutate(payload)}
            />
          ) : undefined
        }
      />

      {entriesQuery.isLoading ? (
        <Skeleton className="h-52 w-full" />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={Trash2}
          title="No wastage recorded"
          body="Report spoilage, spillage or prep errors so stock and food cost stay honest."
        />
      ) : (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Item</th>
                <th className="px-4 py-3 font-semibold">Reason</th>
                <th className="px-4 py-3 text-right font-semibold">Qty</th>
                <th className="px-4 py-3 font-semibold">Reported</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-3 font-medium">{itemName(entry.item_id)}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {entry.reason}
                    {entry.notes && (
                      <span className="block text-xs text-muted-foreground/80">{entry.notes}</span>
                    )}
                  </td>
                  <td className="stat-tabular px-4 py-3 text-right">
                    {formatQuantity(entry.quantity)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {formatDate(entry.created_at)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                        statusTone(entry.status),
                      )}
                    >
                      {entry.status.charAt(0) + entry.status.slice(1).toLowerCase()}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canApprove && entry.status === "PENDING" && (
                      <span className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={decide.isPending}
                          onClick={() => decide.mutate({ id: entry.id, approve: true })}
                        >
                          <Check className="size-4" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={decide.isPending}
                          onClick={() => decide.mutate({ id: entry.id, approve: false })}
                        >
                          <X className="size-4" />
                          Reject
                        </Button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function WastageDialog({
  items,
  pending,
  onSubmit,
}: {
  items: InventoryItem[];
  pending: boolean;
  onSubmit: (payload: {
    item_id: string;
    quantity: number;
    reason: string;
    notes: string;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState<string>(WASTAGE_REASONS[0]);
  const [notes, setNotes] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          Report wastage
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Report wastage</DialogTitle>
          <DialogDescription>
            Entries wait for approval before stock is written off.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!itemId) {
              toast.error("Pick an item");
              return;
            }
            const qty = Number(quantity);
            if (!qty || qty <= 0) {
              toast.error("Quantity must be greater than zero");
              return;
            }
            onSubmit({ item_id: itemId, quantity: qty, reason, notes: notes.trim() });
            setOpen(false);
            setQuantity("1");
            setNotes("");
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="wastage-item">Item</Label>
            <Select value={itemId} onValueChange={setItemId}>
              <SelectTrigger id="wastage-item">
                <SelectValue placeholder="Select an item" />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="wastage-qty">Quantity</Label>
            <Input
              id="wastage-qty"
              type="number"
              min="0.001"
              step="0.001"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="wastage-reason">Reason</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger id="wastage-reason">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WASTAGE_REASONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="wastage-notes">Notes</Label>
            <Textarea
              id="wastage-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={280}
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Submit entry
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
