import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ShieldOff, Soup, Check, X } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatQuantity, type InventoryItem } from "@/lib/inventory";
import {
  PRODUCTION_STATUS_LABELS,
  formatDateTime,
  opsTone,
  type ProductionBatch,
  type Recipe,
} from "@/lib/operations";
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

export const Route = createFileRoute("/_authenticated/production")({
  head: () => ({
    meta: [
      { title: "Production Batches — Synexus RMS" },
      {
        name: "description",
        content:
          "Post central-kitchen production batches that consume recipe ingredients and yield semi-finished stock automatically.",
      },
      { property: "og:title", content: "Production Batches — Synexus RMS" },
      {
        property: "og:description",
        content: "Batch production with automatic ingredient consumption and yield posting.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProductionPage,
});

function ProductionPage() {
  const { can, isAdmin, company, profile, branches, user } = useAuth();
  const queryClient = useQueryClient();

  const canView = isAdmin || can("production_batch.view");
  const canCreate = isAdmin || can("production_batch.create");
  const canPost = isAdmin || can("production_batch.approve") || can("production_batch.update");
  const branchId = profile?.default_branch_id ?? branches[0]?.id ?? null;

  const recipesQuery = useQuery({
    queryKey: ["recipes", "production"],
    queryFn: async (): Promise<Recipe[]> => {
      const { data, error } = await supabase
        .from("recipes")
        .select("*")
        .eq("is_active", true)
        .not("output_item_id", "is", null)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const itemsQuery = useQuery({
    queryKey: ["inventory-items", "production"],
    queryFn: async (): Promise<InventoryItem[]> => {
      const { data, error } = await supabase.from("inventory_items").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const batchesQuery = useQuery({
    queryKey: ["production-batches"],
    queryFn: async (): Promise<ProductionBatch[]> => {
      const { data, error } = await supabase
        .from("production_batches")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const createBatch = useMutation({
    mutationFn: async (input: {
      recipe_id: string;
      output_item_id: string;
      quantity: number;
      batch_number: string;
      notes: string;
    }) => {
      if (!company?.id) throw new Error("No company context");
      if (!branchId) throw new Error("No branch assigned to your profile");
      const { error } = await supabase.from("production_batches").insert({
        company_id: company.id,
        branch_id: branchId,
        recipe_id: input.recipe_id,
        output_item_id: input.output_item_id,
        quantity: input.quantity,
        batch_number: input.batch_number || null,
        notes: input.notes || null,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Production batch drafted");
      void queryClient.invalidateQueries({ queryKey: ["production-batches"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const setStatus = useMutation({
    mutationFn: async (input: { id: string; status: "POSTED" | "CANCELLED" }) => {
      const { error } = await supabase
        .from("production_batches")
        .update(
          input.status === "POSTED"
            ? { status: "POSTED", posted_by: user?.id ?? null, posted_at: new Date().toISOString() }
            : { status: "CANCELLED" },
        )
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: (_data, variables) => {
      toast.success(
        variables.status === "POSTED"
          ? "Batch posted — ingredients consumed and output added to stock"
          : "Batch cancelled",
      );
      void queryClient.invalidateQueries({ queryKey: ["production-batches"] });
      void queryClient.invalidateQueries({ queryKey: ["stock-on-hand"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view production"
        body="Your roles don't include the production_batch.view permission."
      />
    );
  }

  const recipes = recipesQuery.data ?? [];
  const items = itemsQuery.data ?? [];
  const batches = batchesQuery.data ?? [];
  const itemName = (id: string) => items.find((item) => item.id === id)?.name ?? "Item";
  const recipeName = (id: string) => recipes.find((recipe) => recipe.id === id)?.name ?? "Recipe";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        icon={Soup}
        title="Production Batches"
        subtitle="Posting a batch consumes the recipe ingredients and adds the finished output to stock in one move."
        action={
          canCreate ? (
            <BatchDialog
              recipes={recipes}
              pending={createBatch.isPending}
              onSubmit={(payload) => createBatch.mutate(payload)}
            />
          ) : undefined
        }
      />

      {batchesQuery.isLoading ? (
        <Skeleton className="h-52 w-full" />
      ) : batches.length === 0 ? (
        <EmptyState
          icon={Soup}
          title="No production batches yet"
          body="Draft a batch from any recipe that produces a stock item, then post it to move stock."
        />
      ) : (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Recipe</th>
                <th className="px-4 py-3 font-semibold">Output</th>
                <th className="px-4 py-3 text-right font-semibold">Qty</th>
                <th className="px-4 py-3 font-semibold">Created</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {batches.map((batch) => (
                <tr key={batch.id} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-3 font-medium">
                    {recipeName(batch.recipe_id)}
                    {batch.batch_number && (
                      <span className="block text-xs text-muted-foreground">
                        Batch {batch.batch_number}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {itemName(batch.output_item_id)}
                  </td>
                  <td className="stat-tabular px-4 py-3 text-right">
                    {formatQuantity(batch.quantity)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {formatDateTime(batch.created_at)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                        opsTone(batch.status),
                      )}
                    >
                      {PRODUCTION_STATUS_LABELS[batch.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canPost && batch.status === "DRAFT" && (
                      <span className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={setStatus.isPending}
                          onClick={() => setStatus.mutate({ id: batch.id, status: "POSTED" })}
                        >
                          <Check className="size-4" />
                          Post
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={setStatus.isPending}
                          onClick={() => setStatus.mutate({ id: batch.id, status: "CANCELLED" })}
                        >
                          <X className="size-4" />
                          Cancel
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

function BatchDialog({
  recipes,
  pending,
  onSubmit,
}: {
  recipes: Recipe[];
  pending: boolean;
  onSubmit: (payload: {
    recipe_id: string;
    output_item_id: string;
    quantity: number;
    batch_number: string;
    notes: string;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [recipeId, setRecipeId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [batchNumber, setBatchNumber] = useState("");
  const [notes, setNotes] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          New batch
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New production batch</DialogTitle>
          <DialogDescription>
            Drafts do not move stock. Post the batch when production is complete.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const recipe = recipes.find((entry) => entry.id === recipeId);
            if (!recipe?.output_item_id) {
              toast.error("Pick a recipe that produces a stock item");
              return;
            }
            const qty = Number(quantity);
            if (!qty || qty <= 0) {
              toast.error("Quantity must be greater than zero");
              return;
            }
            onSubmit({
              recipe_id: recipe.id,
              output_item_id: recipe.output_item_id,
              quantity: qty,
              batch_number: batchNumber.trim(),
              notes: notes.trim(),
            });
            setOpen(false);
            setQuantity("1");
            setBatchNumber("");
            setNotes("");
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="batch-recipe">Recipe</Label>
            <Select value={recipeId} onValueChange={setRecipeId}>
              <SelectTrigger id="batch-recipe">
                <SelectValue placeholder="Select a production recipe" />
              </SelectTrigger>
              <SelectContent>
                {recipes.map((recipe) => (
                  <SelectItem key={recipe.id} value={recipe.id}>
                    {recipe.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {recipes.length === 0 && (
              <p className="text-xs text-muted-foreground">
                No recipes produce a stock item yet. Set an output item on a recipe first.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="batch-qty">Output quantity</Label>
            <Input
              id="batch-qty"
              type="number"
              min="0.001"
              step="0.001"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="batch-number">Batch number</Label>
            <Input
              id="batch-number"
              value={batchNumber}
              placeholder="Optional"
              onChange={(event) => setBatchNumber(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="batch-notes">Notes</Label>
            <Textarea
              id="batch-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              Create batch
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
