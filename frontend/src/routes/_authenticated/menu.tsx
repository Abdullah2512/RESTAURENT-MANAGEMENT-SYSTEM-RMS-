import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, ShieldOff, UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/inventory";
import {
  STATIONS,
  STATION_LABELS,
  type KitchenStation,
  type MenuCategory,
  type MenuItem,
} from "@/lib/pos";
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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

export const Route = createFileRoute("/_authenticated/menu")({
  head: () => ({
    meta: [
      { title: "Menu Engineering — Synexus RMS" },
      {
        name: "description",
        content:
          "Build the POS menu: categories, dishes, prices, tax, kitchen station routing and live availability toggles.",
      },
      { property: "og:title", content: "Menu Engineering — Synexus RMS" },
      { property: "og:description", content: "Categories, dishes, pricing and station routing." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MenuPage,
});

function MenuPage() {
  const { can, isAdmin, company } = useAuth();
  const queryClient = useQueryClient();

  const canView = isAdmin || can("menu_item.view");
  const canManage = isAdmin || can("menu_item.create");

  const categoriesQuery = useQuery({
    queryKey: ["menu-categories"],
    queryFn: async (): Promise<MenuCategory[]> => {
      const { data, error } = await supabase
        .from("menu_categories")
        .select("*")
        .order("display_order")
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const itemsQuery = useQuery({
    queryKey: ["menu-items"],
    queryFn: async (): Promise<MenuItem[]> => {
      const { data, error } = await supabase.from("menu_items").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const categoryName = useMemo(
    () => new Map((categoriesQuery.data ?? []).map((row) => [row.id, row.name])),
    [categoriesQuery.data],
  );

  const createCategory = useMutation({
    mutationFn: async (input: { name: string; station: KitchenStation; description: string }) => {
      if (!company?.id) throw new Error("No company context");
      const { error } = await supabase.from("menu_categories").insert({
        company_id: company.id,
        name: input.name,
        station: input.station,
        description: input.description || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Category added");
      void queryClient.invalidateQueries({ queryKey: ["menu-categories"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const createItem = useMutation({
    mutationFn: async (input: {
      code: string;
      name: string;
      category_id: string | null;
      price: number;
      tax_percent: number;
      station: KitchenStation;
      prep_minutes: number;
      description: string;
    }) => {
      if (!company?.id) throw new Error("No company context");
      const { error } = await supabase.from("menu_items").insert({
        company_id: company.id,
        code: input.code,
        name: input.name,
        category_id: input.category_id,
        price: input.price,
        tax_percent: input.tax_percent,
        station: input.station,
        prep_minutes: input.prep_minutes,
        description: input.description || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Dish added");
      void queryClient.invalidateQueries({ queryKey: ["menu-items"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleAvailability = useMutation({
    mutationFn: async (input: { id: string; is_available: boolean }) => {
      const { error } = await supabase
        .from("menu_items")
        .update({ is_available: input.is_available })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["menu-items"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view the menu"
        body="Your roles don't include the menu_item.view permission."
      />
    );
  }

  const categories = categoriesQuery.data ?? [];
  const items = itemsQuery.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={UtensilsCrossed}
        title="Menu Engineering"
        subtitle="Everything the POS shows and the kitchen cooks starts here."
      />

      <Tabs defaultValue="items">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="items">Dishes ({items.length})</TabsTrigger>
          <TabsTrigger value="categories">Categories ({categories.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="items" className="space-y-4">
          {canManage && (
            <div className="flex justify-end">
              <ItemDialog
                categories={categories}
                pending={createItem.isPending}
                onSubmit={(payload) => createItem.mutate(payload)}
              />
            </div>
          )}
          {itemsQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : items.length === 0 ? (
            <EmptyState
              icon={UtensilsCrossed}
              title="No dishes yet"
              body="Add your first dish so the POS terminal has something to sell."
            />
          ) : (
            <div className="surface-card overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Dish</TableHead>
                    <TableHead className="hidden md:table-cell">Category</TableHead>
                    <TableHead>Station</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead className="text-right">Available</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <p className="font-medium">{item.name}</p>
                        <p className="text-xs text-muted-foreground">{item.code}</p>
                      </TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                        {item.category_id ? categoryName.get(item.category_id) ?? "—" : "—"}
                      </TableCell>
                      <TableCell className="text-sm">{STATION_LABELS[item.station]}</TableCell>
                      <TableCell className="stat-tabular text-right text-sm">
                        {formatMoney(item.price)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Switch
                          checked={item.is_available}
                          disabled={!canManage}
                          aria-label={`${item.name} availability`}
                          onCheckedChange={(checked) =>
                            toggleAvailability.mutate({ id: item.id, is_available: checked })
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="categories" className="space-y-4">
          {canManage && (
            <div className="flex justify-end">
              <CategoryDialog
                pending={createCategory.isPending}
                onSubmit={(payload) => createCategory.mutate(payload)}
              />
            </div>
          )}
          {categoriesQuery.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : categories.length === 0 ? (
            <EmptyState
              icon={UtensilsCrossed}
              title="No categories yet"
              body="Categories group dishes into the tabs shown on the POS terminal."
            />
          ) : (
            <div className="surface-card overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead>Default station</TableHead>
                    <TableHead className="text-right">Dishes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {categories.map((category) => (
                    <TableRow key={category.id}>
                      <TableCell>
                        <p className="font-medium">{category.name}</p>
                        {category.description && (
                          <p className="text-xs text-muted-foreground">{category.description}</p>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {STATION_LABELS[category.station]}
                      </TableCell>
                      <TableCell className="stat-tabular text-right text-sm">
                        {items.filter((item) => item.category_id === category.id).length}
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

function CategoryDialog({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (payload: { name: string; station: KitchenStation; description: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [station, setStation] = useState<KitchenStation>("KITCHEN");
  const [description, setDescription] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Plus className="size-4" />
          New category
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New category</DialogTitle>
          <DialogDescription>Categories become the POS browsing tabs.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) {
              toast.error("Name is required");
              return;
            }
            onSubmit({ name: name.trim(), station, description: description.trim() });
            setOpen(false);
            setName("");
            setDescription("");
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="cat-name">Name</Label>
            <Input
              id="cat-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Default station</Label>
            <Select value={station} onValueChange={(value) => setStation(value as KitchenStation)}>
              <SelectTrigger aria-label="Station">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {STATION_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="cat-desc">Description</Label>
            <Textarea
              id="cat-desc"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={280}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Save category
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ItemDialog({
  categories,
  pending,
  onSubmit,
}: {
  categories: MenuCategory[];
  pending: boolean;
  onSubmit: (payload: {
    code: string;
    name: string;
    category_id: string | null;
    price: number;
    tax_percent: number;
    station: KitchenStation;
    prep_minutes: number;
    description: string;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [price, setPrice] = useState("0");
  const [taxPercent, setTaxPercent] = useState("0");
  const [station, setStation] = useState<KitchenStation>("KITCHEN");
  const [prepMinutes, setPrepMinutes] = useState("10");
  const [description, setDescription] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          New dish
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New dish</DialogTitle>
          <DialogDescription>
            The station decides which kitchen screen the ticket lands on.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!code.trim() || !name.trim()) {
              toast.error("Code and name are required");
              return;
            }
            onSubmit({
              code: code.trim().toUpperCase(),
              name: name.trim(),
              category_id: categoryId || null,
              price: Number(price) || 0,
              tax_percent: Number(taxPercent) || 0,
              station,
              prep_minutes: Number(prepMinutes) || 10,
              description: description.trim(),
            });
            setOpen(false);
            setCode("");
            setName("");
            setPrice("0");
            setDescription("");
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="item-code">Code</Label>
              <Input
                id="item-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                maxLength={24}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="item-name">Name</Label>
              <Input
                id="item-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={120}
                required
              />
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
            <div className="space-y-2">
              <Label>Station</Label>
              <Select value={station} onValueChange={(value) => setStation(value as KitchenStation)}>
                <SelectTrigger aria-label="Dish station">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {STATION_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="item-price">Price</Label>
              <Input
                id="item-price"
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="item-tax">Tax %</Label>
              <Input
                id="item-tax"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={taxPercent}
                onChange={(event) => setTaxPercent(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="item-prep">Prep minutes</Label>
              <Input
                id="item-prep"
                type="number"
                min="1"
                max="240"
                value={prepMinutes}
                onChange={(event) => setPrepMinutes(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="item-desc">Description</Label>
            <Textarea
              id="item-desc"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={400}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Save dish
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
