import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Package, Plus, Ruler, Search, ShieldOff, Tags } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import {
  ITEM_KIND_LABELS,
  formatQuantity,
  type InventoryItem,
  type ItemCategory,
  type ItemKind,
  type Unit,
} from "@/lib/inventory";
import { Badge } from "@/components/ui/badge";
import ItemDetailsDialog from "@/components/item-details-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/inventory-items")({
  head: () => ({
    meta: [
      { title: "Inventory Items — Synexus RMS" },
      {
        name: "description",
        content:
          "Maintain raw materials, packaging and semi-finished goods with units, categories, reorder levels and standard costs.",
      },
      { property: "og:title", content: "Inventory Items — Synexus RMS" },
      {
        property: "og:description",
        content: "Item master with units of measure, categories and reorder levels.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: InventoryItemsPage,
});

const ITEM_KINDS = Object.keys(ITEM_KIND_LABELS) as ItemKind[];

function InventoryItemsPage() {
  const { can, isAdmin, company } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");

  const canEdit = isAdmin || can("inventory_item.create");
  const companyId = company?.id ?? null;

  const itemsQuery = useQuery({
    queryKey: ["inventory-items"],
    queryFn: async (): Promise<InventoryItem[]> => {
      const { data, error } = await supabase
        .from("inventory_items")
        .select("*")
        .order("name", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    enabled: can("inventory_item.view") || isAdmin,
  });

  const categoriesQuery = useQuery({
    queryKey: ["item-categories"],
    queryFn: async (): Promise<ItemCategory[]> => {
      const { data, error } = await supabase
        .from("item_categories")
        .select("*")
        .order("name", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const unitsQuery = useQuery({
    queryKey: ["units"],
    queryFn: async (): Promise<Unit[]> => {
      const { data, error } = await supabase
        .from("units")
        .select("*")
        .order("code", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const categoryName = useMemo(
    () => new Map((categoriesQuery.data ?? []).map((row) => [row.id, row.name])),
    [categoriesQuery.data],
  );
  const unitCode = useMemo(
    () => new Map((unitsQuery.data ?? []).map((row) => [row.id, row.code])),
    [unitsQuery.data],
  );

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = itemsQuery.data ?? [];
    if (!term) return list;
    return list.filter(
      (row) =>
        row.name.toLowerCase().includes(term) || row.code.toLowerCase().includes(term),
    );
  }, [itemsQuery.data, search]);

  const invalidate = (key: string) => queryClient.invalidateQueries({ queryKey: [key] });

  const saveItem = useMutation({
    mutationFn: async (payload: any) => {
      if (!companyId) throw new Error("No company context");
      const insertPayload = { ...payload, company_id: companyId } as any;
      const { error } = await supabase.from("inventory_items").insert(insertPayload);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Item created");
      void invalidate("inventory-items");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const saveCategory = useMutation({
    mutationFn: async (payload: { name: string; description: string | null }) => {
      if (!companyId) throw new Error("No company context");
      const { error } = await supabase
        .from("item_categories")
        .insert({ ...payload, company_id: companyId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Category created");
      void invalidate("item-categories");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const saveUnit = useMutation({
    mutationFn: async (payload: { code: string; name: string; base_factor: number }) => {
      if (!companyId) throw new Error("No company context");
      const { error } = await supabase.from("units").insert({ ...payload, company_id: companyId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Unit created");
      void invalidate("units");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleActive = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase
        .from("inventory_items")
        .update({ is_active })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => void invalidate("inventory-items"),
    onError: (error: Error) => toast.error(error.message),
  });

  const updateItem = useMutation({
    mutationFn: async (payload: { id: string; changes: Record<string, unknown> }) => {
      const { id, changes } = payload;
      const { error } = await supabase.from("inventory_items").update(changes as any).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Item updated");
      void invalidate("inventory-items");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteItem = useMutation({
    mutationFn: async (id: string) => {
      // Prevent deleting items that still have stock on hand
      const { data: soh, error: sohErr } = await supabase.from("stock_on_hand").select("quantity").eq("item_id", id);
      if (sohErr) throw sohErr;
      const nonZero = (soh ?? []).some((r: any) => Number(r.quantity) !== 0);
      if (nonZero) throw new Error("Cannot delete item with stock on hand. Zero stock first.");
      const { error } = await supabase.from("inventory_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Item deleted");
      void invalidate("inventory-items");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!can("inventory_item.view") && !isAdmin) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view inventory items"
        body="Your roles don't include the inventory_item.view permission."
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={Package}
        title="Inventory Items"
        subtitle="The item master behind purchasing, stock movements and recipe costing."
        action={
          canEdit ? (
            <ItemDialog
              categories={categoriesQuery.data ?? []}
              units={unitsQuery.data ?? []}
              pending={saveItem.isPending}
              onSubmit={(payload) => saveItem.mutate(payload)}
            />
          ) : undefined
        }
      />

      <Tabs defaultValue="items">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="items">Items</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
          <TabsTrigger value="units">Units</TabsTrigger>
        </TabsList>

        <TabsContent value="items" className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search code or name"
              className="pl-9"
              maxLength={120}
              aria-label="Search items"
            />
          </div>

          {itemsQuery.isLoading ? (
            <div className="surface-card space-y-3 p-5">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Package}
              title={search ? "No matching items" : "No items yet"}
              body={
                search
                  ? "Try a different code or name."
                  : "Create your first raw material to start purchasing and tracking stock."
              }
            />
          ) : (
            <div className="surface-card overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="hidden md:table-cell">Category</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Reorder level</TableHead>
                    <TableHead className="text-right">Std. cost</TableHead>
                    {canEdit && <TableHead className="text-right">Active</TableHead>}
{canEdit && <TableHead className="text-right">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id} className={row.is_active ? undefined : "opacity-60"}>
                      <TableCell>
                        <p className="font-medium">{row.name}</p>
                        <p className="text-xs text-muted-foreground">{row.code}</p>
                      </TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                        {row.category_id ? categoryName.get(row.category_id) ?? "—" : "—"}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{ITEM_KIND_LABELS[row.kind]}</Badge>
                      </TableCell>
                      <TableCell className="stat-tabular text-right text-sm">
                        {formatQuantity(row.reorder_level)}{" "}
                        <span className="text-muted-foreground">
                          {row.stock_unit_id ? unitCode.get(row.stock_unit_id) ?? "" : ""}
                        </span>
                      </TableCell>
                      <TableCell className="stat-tabular text-right text-sm">
                        {formatQuantity(row.standard_cost)}
                      </TableCell>
                      {canEdit && (
                        <TableCell className="text-right">
                          <Checkbox
                            checked={row.is_active}
                            aria-label={`Toggle ${row.name} active`}
                            onCheckedChange={(checked) =>
                              toggleActive.mutate({ id: row.id, is_active: Boolean(checked) })
                            }
                          />
                        </TableCell>
                      )}
                      {canEdit && (
                        <TableCell className="text-right">
                          <ItemDetailsDialog
                            item={row}
                            categories={categoriesQuery.data ?? []}
                            units={unitsQuery.data ?? []}
                            updateMutation={updateItem}
                            deleteMutation={deleteItem}
                            onSaved={() => invalidate("inventory-items")}
                            onDeleted={() => invalidate("inventory-items")}
                          />
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="categories" className="space-y-4">
          {canEdit && (
            <CategoryDialog
              pending={saveCategory.isPending}
              onSubmit={(payload) => saveCategory.mutate(payload)}
            />
          )}
          {(categoriesQuery.data ?? []).length === 0 ? (
            <EmptyState
              icon={Tags}
              title="No categories yet"
              body="Categories group items for reporting and stock valuation."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(categoriesQuery.data ?? []).map((row) => (
                <div key={row.id} className="surface-card p-4">
                  <p className="font-medium">{row.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.description || "No description"}
                  </p>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="units" className="space-y-4">
          {canEdit && (
            <UnitDialog pending={saveUnit.isPending} onSubmit={(payload) => saveUnit.mutate(payload)} />
          )}
          {(unitsQuery.data ?? []).length === 0 ? (
            <EmptyState
              icon={Ruler}
              title="No units yet"
              body="Add units such as KG, GM, LTR or PCS before creating items."
            />
          ) : (
            <div className="surface-card overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead className="text-right">Base factor</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(unitsQuery.data ?? []).map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">{row.code}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{row.name}</TableCell>
                      <TableCell className="stat-tabular text-right text-sm">
                        {formatQuantity(row.base_factor)}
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

function ItemDialog({
  categories,
  units,
  pending,
  onSubmit,
}: {
  categories: ItemCategory[];
  units: Unit[];
  pending: boolean;
  onSubmit: (payload: Record<string, unknown>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ItemKind>("RAW");
  const [categoryId, setCategoryId] = useState("");
  const [stockUnitId, setStockUnitId] = useState("");
  const [purchaseUnitId, setPurchaseUnitId] = useState("");
  const [factor, setFactor] = useState("1");
  const [reorder, setReorder] = useState("0");
  const [cost, setCost] = useState("0");
  const [perishable, setPerishable] = useState(false);
  const [shelfLife, setShelfLife] = useState("");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!code.trim() || !name.trim()) {
      toast.error("Code and name are required");
      return;
    }
    onSubmit({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      kind,
      category_id: categoryId || null,
      stock_unit_id: stockUnitId || null,
      purchase_unit_id: purchaseUnitId || stockUnitId || null,
      purchase_to_stock_factor: Number(factor) || 1,
      reorder_level: Number(reorder) || 0,
      standard_cost: Number(cost) || 0,
      is_perishable: perishable,
      shelf_life_days: shelfLife ? Number(shelfLife) : null,
    });
    setOpen(false);
    setCode("");
    setName("");
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          New item
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New inventory item</DialogTitle>
          <DialogDescription>
            Stock unit drives the ledger; purchase unit drives supplier pricing.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="item-code">Code</Label>
              <Input
                id="item-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="RM-0001"
                maxLength={40}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="item-name">Name</Label>
              <Input
                id="item-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Chicken breast"
                maxLength={160}
                required
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={kind} onValueChange={(value) => setKind(value as ItemKind)}>
                <SelectTrigger aria-label="Item type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ITEM_KINDS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {ITEM_KIND_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Category</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger aria-label="Category">
                  <SelectValue placeholder="Uncategorised" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label>Stock unit</Label>
              <Select value={stockUnitId} onValueChange={setStockUnitId}>
                <SelectTrigger aria-label="Stock unit">
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  {units.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Purchase unit</Label>
              <Select value={purchaseUnitId} onValueChange={setPurchaseUnitId}>
                <SelectTrigger aria-label="Purchase unit">
                  <SelectValue placeholder="Same" />
                </SelectTrigger>
                <SelectContent>
                  {units.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="item-factor">Conversion</Label>
              <Input
                id="item-factor"
                type="number"
                step="0.0001"
                min="0"
                value={factor}
                onChange={(event) => setFactor(event.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="item-reorder">Reorder level</Label>
              <Input
                id="item-reorder"
                type="number"
                step="0.001"
                min="0"
                value={reorder}
                onChange={(event) => setReorder(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="item-cost">Standard cost</Label>
              <Input
                id="item-cost"
                type="number"
                step="0.01"
                min="0"
                value={cost}
                onChange={(event) => setCost(event.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Checkbox
              id="item-perishable"
              checked={perishable}
              onCheckedChange={(checked) => setPerishable(Boolean(checked))}
            />
            <Label htmlFor="item-perishable" className="font-normal">
              Perishable — track batch and expiry on receiving
            </Label>
          </div>

          {perishable && (
            <div className="space-y-2">
              <Label htmlFor="item-shelf">Shelf life (days)</Label>
              <Input
                id="item-shelf"
                type="number"
                min="0"
                value={shelfLife}
                onChange={(event) => setShelfLife(event.target.value)}
              />
            </div>
          )}

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Create item
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CategoryDialog({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (payload: { name: string; description: string | null }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" />
          New category
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New item category</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            onSubmit({ name: name.trim(), description: description.trim() || null });
            setOpen(false);
            setName("");
            setDescription("");
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="cat-name">Name</Label>
            <Input
              id="cat-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cat-desc">Description</Label>
            <Textarea
              id="cat-desc"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={400}
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function UnitDialog({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (payload: { code: string; name: string; base_factor: number }) => void;
}) {
  // existing UnitDialog implementation
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [factor, setFactor] = useState("1");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" />
          New unit
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New unit of measure</DialogTitle>
          <DialogDescription>
            Base factor converts this unit to your base unit — 1000 GM per KG, for example.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!code.trim() || !name.trim()) return;
            onSubmit({
              code: code.trim().toUpperCase(),
              name: name.trim(),
              base_factor: Number(factor) || 1,
            });
            setOpen(false);
            setCode("");
            setName("");
            setFactor("1");
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="unit-code">Code</Label>
              <Input
                id="unit-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="KG"
                maxLength={12}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="unit-name">Name</Label>
              <Input
                id="unit-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Kilogram"
                maxLength={80}
                required
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="unit-factor">Base factor</Label>
            <Input
              id="unit-factor"
              type="number"
              step="0.0001"
              min="0"
              value={factor}
              onChange={(event) => setFactor(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
