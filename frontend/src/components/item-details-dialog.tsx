import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { ITEM_KIND_LABELS } from "@/lib/inventory";
import type { InventoryItem, ItemCategory, Unit, ItemKind } from "@/lib/inventory";
import { Select as _Select } from "@/components/ui/select";
import { formatQuantity } from "@/lib/inventory";

export default function ItemDetailsDialog({
  item,
  categories,
  units,
  updateMutation,
  deleteMutation,
  onSaved,
  onDeleted,
}: {
  item: InventoryItem;
  categories: ItemCategory[];
  units: Unit[];
  updateMutation: any;
  deleteMutation: any;
  onSaved?: () => void;
  onDeleted?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(item.name);
  const [code, setCode] = useState(item.code);
  const [kind, setKind] = useState<ItemKind>(item.kind as ItemKind);
  const [categoryId, setCategoryId] = useState(item.category_id ?? "");
  const [stockUnitId, setStockUnitId] = useState(item.stock_unit_id ?? "");
  const [purchaseUnitId, setPurchaseUnitId] = useState(item.purchase_unit_id ?? item.stock_unit_id ?? "");
  const [factor, setFactor] = useState(String(item.purchase_to_stock_factor ?? 1));
  const [reorder, setReorder] = useState(String(item.reorder_level ?? 0));
  const [cost, setCost] = useState(String(item.standard_cost ?? 0));
  const [perishable, setPerishable] = useState(Boolean(item.is_perishable));
  const [shelfLife, setShelfLife] = useState(String(item.shelf_life_days ?? ""));

  function openView() {
    setEditing(false);
    setOpen(true);
  }

  function startEdit() {
    setEditing(true);
  }

  async function save() {
    const changes: Record<string, unknown> = {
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
    };
    updateMutation.mutate({ id: item.id, changes });
    setEditing(false);
    setOpen(false);
    onSaved && onSaved();
  }

  function confirmDelete() {
    if (!window.confirm(`Delete item ${item.name}? This action cannot be undone.`)) return;
    deleteMutation.mutate(item.id, {
      onSuccess: () => {
        onDeleted && onDeleted();
        setOpen(false);
      },
    });
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={openView}>
        View
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${item.name}` : item.name}</DialogTitle>
            <DialogDescription>{item.code}</DialogDescription>
          </DialogHeader>

          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
              className="space-y-4"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-code">Code</Label>
                  <Input id="edit-code" value={code} onChange={(e) => setCode(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-name">Name</Label>
                  <Input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Type</Label>
                  <Select value={kind} onValueChange={(v) => setKind(v as ItemKind)}>
                    <SelectTrigger aria-label="Item type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.keys(ITEM_KIND_LABELS).map((k) => (
                        <SelectItem key={k} value={k}>
                          {ITEM_KIND_LABELS[k as ItemKind]}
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
                  <Label htmlFor="edit-factor">Conversion</Label>
                  <Input id="edit-factor" type="number" step="0.0001" min="0" value={factor} onChange={(e) => setFactor(e.target.value)} />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-reorder">Reorder level</Label>
                  <Input id="edit-reorder" type="number" step="0.001" min="0" value={reorder} onChange={(e) => setReorder(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-cost">Standard cost</Label>
                  <Input id="edit-cost" type="number" step="0.01" min="0" value={cost} onChange={(e) => setCost(e.target.value)} />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Checkbox id="edit-perishable" checked={perishable} onCheckedChange={(c) => setPerishable(Boolean(c))} />
                <Label htmlFor="edit-perishable" className="font-normal">Perishable — track batch and expiry on receiving</Label>
              </div>

              {perishable && (
                <div className="space-y-2">
                  <Label htmlFor="edit-shelf">Shelf life (days)</Label>
                  <Input id="edit-shelf" type="number" min="0" value={shelfLife} onChange={(e) => setShelfLife(e.target.value)} />
                </div>
              )}

              <DialogFooter>
                <Button type="button" variant="destructive" onClick={confirmDelete}>
                  Delete
                </Button>
                <Button type="submit">Save</Button>
              </DialogFooter>
            </form>
          ) : (
            <div className="space-y-3">
              <div>
                <p className="font-medium">Code</p>
                <p className="text-sm text-muted-foreground">{item.code}</p>
              </div>
              <div>
                <p className="font-medium">Category</p>
                <p className="text-sm text-muted-foreground">{item.category_id ? categories.find((c) => c.id === item.category_id)?.name ?? "—" : "—"}</p>
              </div>
              <div>
                <p className="font-medium">Type</p>
                <p className="text-sm text-muted-foreground">{ITEM_KIND_LABELS[item.kind]}</p>
              </div>
              <div>
                <p className="font-medium">Reorder level</p>
                <p className="text-sm text-muted-foreground">{formatQuantity(item.reorder_level)} {item.stock_unit_id ? units.find((u) => u.id === item.stock_unit_id)?.code ?? "" : ""}</p>
              </div>
              <div>
                <p className="font-medium">Standard cost</p>
                <p className="text-sm text-muted-foreground">{formatQuantity(item.standard_cost)}</p>
              </div>

              <div className="flex gap-2 justify-end">
                <Button variant="ghost" onClick={startEdit}>Edit</Button>
                <Button variant="destructive" onClick={confirmDelete}>Delete</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
