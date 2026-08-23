import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, ScrollText, ShieldOff, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney, formatQuantity, type InventoryItem, type StockOnHand } from "@/lib/inventory";
import { recipeCost, type Recipe, type RecipeLine } from "@/lib/operations";
import type { MenuItem } from "@/lib/pos";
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
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/recipes")({
  head: () => ({
    meta: [
      { title: "Recipes & BOM — Synexus RMS" },
      {
        name: "description",
        content:
          "Build ingredient bills of material with yields and loss percentages so every dish has a costed recipe card.",
      },
      { property: "og:title", content: "Recipes & BOM — Synexus RMS" },
      {
        property: "og:description",
        content: "Costed recipe cards with ingredient lines, yields and loss percentages.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RecipesPage,
});

function RecipesPage() {
  const { can, isAdmin, company } = useAuth();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const canView = isAdmin || can("recipe.view");
  const canEdit = isAdmin || can("recipe.create") || can("recipe.update");

  const recipesQuery = useQuery({
    queryKey: ["recipes"],
    queryFn: async (): Promise<Recipe[]> => {
      const { data, error } = await supabase.from("recipes").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const linesQuery = useQuery({
    queryKey: ["recipe-lines"],
    queryFn: async (): Promise<RecipeLine[]> => {
      const { data, error } = await supabase.from("recipe_lines").select("*");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const itemsQuery = useQuery({
    queryKey: ["inventory-items", "recipes"],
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

  const menuQuery = useQuery({
    queryKey: ["menu-items", "recipes"],
    queryFn: async (): Promise<MenuItem[]> => {
      const { data, error } = await supabase
        .from("menu_items")
        .select("*")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const stockQuery = useQuery({
    queryKey: ["stock-on-hand", "recipes"],
    queryFn: async (): Promise<StockOnHand[]> => {
      const { data, error } = await supabase.from("stock_on_hand").select("*");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const createRecipe = useMutation({
    mutationFn: async (input: {
      name: string;
      menu_item_id: string | null;
      output_item_id: string | null;
      yield_quantity: number;
      labour_cost: number;
      overhead_cost: number;
    }) => {
      if (!company?.id) throw new Error("No company context");
      const { error } = await supabase.from("recipes").insert({ ...input, company_id: company.id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Recipe card created");
      void queryClient.invalidateQueries({ queryKey: ["recipes"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const addLine = useMutation({
    mutationFn: async (input: {
      recipe_id: string;
      item_id: string;
      quantity: number;
      loss_percent: number;
    }) => {
      if (!company?.id) throw new Error("No company context");
      const { error } = await supabase
        .from("recipe_lines")
        .insert({ ...input, company_id: company.id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Ingredient added");
      void queryClient.invalidateQueries({ queryKey: ["recipe-lines"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const removeLine = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("recipe_lines").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["recipe-lines"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const items = itemsQuery.data ?? [];
  const recipes = recipesQuery.data ?? [];
  const lines = linesQuery.data ?? [];
  const stock = stockQuery.data ?? [];

  const costOf = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) map.set(item.id, Number(item.standard_cost ?? 0));
    for (const row of stock) {
      const avg = Number(row.average_cost ?? 0);
      if (avg > 0) map.set(row.item_id, avg);
    }
    return (itemId: string) => map.get(itemId) ?? 0;
  }, [items, stock]);

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view recipes"
        body="Your roles don't include the recipe.view permission."
      />
    );
  }

  const selected = recipes.find((recipe) => recipe.id === selectedId) ?? null;
  const selectedLines = selected ? lines.filter((line) => line.recipe_id === selected.id) : [];
  const itemName = (id: string) => items.find((item) => item.id === id)?.name ?? "Ingredient";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={ScrollText}
        title="Recipes & BOM"
        subtitle="Ingredient bills of material feed plate costing and production batches."
        action={
          canEdit ? (
            <RecipeDialog
              menuItems={menuQuery.data ?? []}
              items={items}
              pending={createRecipe.isPending}
              onSubmit={(payload) => createRecipe.mutate(payload)}
            />
          ) : undefined
        }
      />

      {recipesQuery.isLoading ? (
        <Skeleton className="h-52 w-full" />
      ) : recipes.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No recipes yet"
          body="Create a recipe card, add its ingredients, and costing plus production will follow."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="surface-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Recipe</th>
                  <th className="px-4 py-3 text-right font-semibold">Yield</th>
                  <th className="px-4 py-3 text-right font-semibold">Lines</th>
                  <th className="px-4 py-3 text-right font-semibold">Cost / yield</th>
                </tr>
              </thead>
              <tbody>
                {recipes.map((recipe) => {
                  const recipeLines = lines.filter((line) => line.recipe_id === recipe.id);
                  const cost = recipeCost(recipe, recipeLines, costOf);
                  return (
                    <tr
                      key={recipe.id}
                      onClick={() => setSelectedId(recipe.id)}
                      className={`cursor-pointer border-b border-border/60 last:border-0 hover:bg-muted/40 ${
                        selectedId === recipe.id ? "bg-muted/50" : ""
                      }`}
                    >
                      <td className="px-4 py-3 font-medium">{recipe.name}</td>
                      <td className="stat-tabular px-4 py-3 text-right">
                        {formatQuantity(recipe.yield_quantity)}
                      </td>
                      <td className="stat-tabular px-4 py-3 text-right text-muted-foreground">
                        {recipeLines.length}
                      </td>
                      <td className="stat-tabular px-4 py-3 text-right">
                        {formatMoney(cost.perYield)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="surface-card p-4">
            {!selected ? (
              <p className="text-sm text-muted-foreground">
                Select a recipe to see and edit its ingredient lines.
              </p>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold">{selected.name}</h2>
                  <p className="text-xs text-muted-foreground">
                    Yield {formatQuantity(selected.yield_quantity)} · labour{" "}
                    {formatMoney(selected.labour_cost)} · overhead{" "}
                    {formatMoney(selected.overhead_cost)}
                  </p>
                </div>

                <ul className="space-y-2">
                  {selectedLines.length === 0 && (
                    <li className="text-sm text-muted-foreground">No ingredients yet.</li>
                  )}
                  {selectedLines.map((line) => (
                    <li
                      key={line.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2 text-sm"
                    >
                      <span>
                        {itemName(line.item_id)}
                        <span className="block text-xs text-muted-foreground">
                          {formatQuantity(line.quantity)} · loss {Number(line.loss_percent)}% ·{" "}
                          {formatMoney(Number(line.quantity) * costOf(line.item_id))}
                        </span>
                      </span>
                      {canEdit && (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Remove ingredient"
                          onClick={() => removeLine.mutate(line.id)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>

                {canEdit && (
                  <LineForm
                    items={items}
                    pending={addLine.isPending}
                    onSubmit={(payload) => addLine.mutate({ recipe_id: selected.id, ...payload })}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function RecipeDialog({
  menuItems,
  items,
  pending,
  onSubmit,
}: {
  menuItems: MenuItem[];
  items: InventoryItem[];
  pending: boolean;
  onSubmit: (payload: {
    name: string;
    menu_item_id: string | null;
    output_item_id: string | null;
    yield_quantity: number;
    labour_cost: number;
    overhead_cost: number;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [menuItemId, setMenuItemId] = useState("none");
  const [outputItemId, setOutputItemId] = useState("none");
  const [yieldQuantity, setYieldQuantity] = useState("1");
  const [labour, setLabour] = useState("0");
  const [overhead, setOverhead] = useState("0");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          New recipe
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New recipe card</DialogTitle>
          <DialogDescription>
            Link it to a menu dish for costing, or to a stock item for production batches.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) {
              toast.error("Give the recipe a name");
              return;
            }
            const qty = Number(yieldQuantity);
            if (!qty || qty <= 0) {
              toast.error("Yield must be greater than zero");
              return;
            }
            onSubmit({
              name: name.trim(),
              menu_item_id: menuItemId === "none" ? null : menuItemId,
              output_item_id: outputItemId === "none" ? null : outputItemId,
              yield_quantity: qty,
              labour_cost: Number(labour) || 0,
              overhead_cost: Number(overhead) || 0,
            });
            setOpen(false);
            setName("");
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="recipe-name">Name</Label>
            <Input
              id="recipe-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Chicken biryani — 1 pan"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="recipe-menu">Menu dish (optional)</Label>
            <Select value={menuItemId} onValueChange={setMenuItemId}>
              <SelectTrigger id="recipe-menu">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not linked</SelectItem>
                {menuItems.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="recipe-output">Produces stock item (optional)</Label>
            <Select value={outputItemId} onValueChange={setOutputItemId}>
              <SelectTrigger id="recipe-output">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not linked</SelectItem>
                {items.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="recipe-yield">Yield</Label>
              <Input
                id="recipe-yield"
                type="number"
                min="0.001"
                step="0.001"
                value={yieldQuantity}
                onChange={(event) => setYieldQuantity(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="recipe-labour">Labour</Label>
              <Input
                id="recipe-labour"
                type="number"
                min="0"
                step="0.01"
                value={labour}
                onChange={(event) => setLabour(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="recipe-overhead">Overhead</Label>
              <Input
                id="recipe-overhead"
                type="number"
                min="0"
                step="0.01"
                value={overhead}
                onChange={(event) => setOverhead(event.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Create recipe
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LineForm({
  items,
  pending,
  onSubmit,
}: {
  items: InventoryItem[];
  pending: boolean;
  onSubmit: (payload: { item_id: string; quantity: number; loss_percent: number }) => void;
}) {
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [loss, setLoss] = useState("0");

  return (
    <form
      className="space-y-3 border-t border-border/60 pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!itemId) {
          toast.error("Pick an ingredient");
          return;
        }
        const qty = Number(quantity);
        if (!qty || qty <= 0) {
          toast.error("Quantity must be greater than zero");
          return;
        }
        onSubmit({ item_id: itemId, quantity: qty, loss_percent: Number(loss) || 0 });
        setQuantity("1");
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="line-item">Ingredient</Label>
        <Select value={itemId} onValueChange={setItemId}>
          <SelectTrigger id="line-item">
            <SelectValue placeholder="Select item" />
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
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="line-qty">Quantity</Label>
          <Input
            id="line-qty"
            type="number"
            min="0.001"
            step="0.001"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="line-loss">Loss %</Label>
          <Input
            id="line-loss"
            type="number"
            min="0"
            max="99"
            step="0.1"
            value={loss}
            onChange={(event) => setLoss(event.target.value)}
          />
        </div>
      </div>
      <Button type="submit" variant="outline" className="w-full" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        Add ingredient
      </Button>
    </form>
  );
}
