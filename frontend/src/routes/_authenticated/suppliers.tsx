import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Search, ShieldOff, Truck } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney, type Supplier } from "@/lib/inventory";
import { Badge } from "@/components/ui/badge";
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
import EditForm from "@/components/supplier-edit-form";

export const Route = createFileRoute("/_authenticated/suppliers")({
  head: () => ({
    meta: [
      { title: "Suppliers — Synexus RMS" },
      {
        name: "description",
        content:
          "Manage restaurant vendors with contact details, payment terms and purchase history for procurement.",
      },
      { property: "og:title", content: "Suppliers — Synexus RMS" },
      {
        property: "og:description",
        content: "Vendor master with payment terms and contact details.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SuppliersPage,
});

function SuppliersPage() {
  const { can, isAdmin, company } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");

  const canView = isAdmin || can("supplier.view");
  const canEdit = isAdmin || can("supplier.create");
  const symbol = "Rs";

  const suppliersQuery = useQuery({
    queryKey: ["suppliers"],
    queryFn: async (): Promise<Supplier[]> => {
      const { data, error } = await supabase
        .from("suppliers")
        .select("*")
        .order("name", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const createSupplier = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      if (!company?.id) throw new Error("No company context");
      const { error } = await supabase
        .from("suppliers")
        .insert({ ...payload, company_id: company.id } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Supplier created");
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);

  const updateSupplier = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: Record<string, any> }) => {
      const { error } = await supabase.from("suppliers").update(payload).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Supplier updated");
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      setEditingSupplier(null);
      setSelectedSupplier(null);
    },
    onError: (e: any) => toast.error(e?.message || "Failed to update supplier"),
  });

  const deleteSupplier = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("suppliers").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Supplier deleted");
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      setSelectedSupplier(null);
    },
    onError: (e: any) => toast.error(e?.message || "Failed to delete supplier"),
  });

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = suppliersQuery.data ?? [];
    if (!term) return list;
    return list.filter(
      (row) =>
        row.name.toLowerCase().includes(term) ||
        row.code.toLowerCase().includes(term) ||
        (row.phone ?? "").includes(term),
    );
  }, [suppliersQuery.data, search]);

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view suppliers"
        body="Your roles don't include the supplier.view permission."
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={Truck}
        title="Suppliers"
        subtitle="Vendors you buy from, with the payment terms that drive your payables ageing."
        action={
          canEdit ? (
            <SupplierDialog
              pending={createSupplier.isPending}
              onSubmit={(payload) => createSupplier.mutate(payload)}
            />
          ) : undefined
        }
      />

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name, code or phone"
          className="pl-9"
          maxLength={120}
          aria-label="Search suppliers"
        />
      </div>

      {suppliersQuery.isLoading ? (
        <div className="surface-card space-y-3 p-5">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : suppliersQuery.isError ? (
        <EmptyState
          icon={ShieldOff}
          title="Couldn't load suppliers"
          body={(suppliersQuery.error as Error).message}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Truck}
          title={search ? "No matching suppliers" : "No suppliers yet"}
          body={
            search
              ? "Try a different name or code."
              : "Add your first vendor to start raising purchase orders."
          }
        />
      ) : (
        <div className="surface-card overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Supplier</TableHead>
                <TableHead className="hidden md:table-cell">Contact</TableHead>
                <TableHead className="text-right">Terms</TableHead>
                <TableHead className="text-right">Opening balance</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} className={row.is_active ? undefined : "opacity-60"}>
                  <TableCell>
                    <p className="font-medium">{row.name}</p>
                    <p className="text-xs text-muted-foreground">{row.code}</p>
                    {!row.is_active && (
                      <Badge variant="outline" className="mt-1 text-muted-foreground">
                        Inactive
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    <p>{row.contact_person || "—"}</p>
                    <p className="text-xs">{row.phone || row.email || ""}</p>
                  </TableCell>
                  <TableCell className="stat-tabular text-right text-sm">
                    {row.payment_terms_days} days
                  </TableCell>
                  <TableCell className="stat-tabular text-right text-sm">
                    {formatMoney(row.opening_balance, symbol)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setSelectedSupplier(row)}>
                        View
                      </Button>
                      {(isAdmin || can("supplier.create")) && (
                        <Button size="sm" onClick={() => setEditingSupplier(row)}>
                          Edit
                        </Button>
                      )}
                      {(isAdmin || can("supplier.delete")) && (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={async () => {
                            if (!confirm(`Delete supplier ${row.name}? This cannot be undone.`)) return;
                            try {
                              await deleteSupplier.mutateAsync(row.id);
                              toast.success("Supplier deleted");
                              await queryClient.invalidateQueries({ queryKey: ["suppliers"] });
                            } catch (e: any) {
                              toast.error(e?.message || "Failed to delete supplier");
                            }
                          }}
                        >
                          Delete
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

      {/* View supplier dialog */}
      <Dialog open={Boolean(selectedSupplier)} onOpenChange={(open) => !open && setSelectedSupplier(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Supplier {selectedSupplier?.name}</DialogTitle>
            <DialogDescription>
              {selectedSupplier?.code} · {selectedSupplier?.contact_person ?? "—"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <div className="text-sm text-muted-foreground">Contact</div>
              <div className="font-medium">{selectedSupplier?.contact_person ?? "—"}</div>
              <div className="text-xs text-muted-foreground">{selectedSupplier?.phone ?? selectedSupplier?.email ?? "—"}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Address</div>
              <div className="font-medium">{selectedSupplier?.address ?? "—"}</div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-sm text-muted-foreground">Payment terms</div>
                <div className="font-medium">{selectedSupplier?.payment_terms_days} days</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Opening balance</div>
                <div className="font-medium">{formatMoney(selectedSupplier?.opening_balance, symbol)}</div>
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              {(isAdmin || can("supplier.create")) && (
                <Button onClick={() => {
                  setEditingSupplier(selectedSupplier);
                  setSelectedSupplier(null);
                }}>
                  Edit
                </Button>
              )}
              {(isAdmin || can("supplier.delete")) && selectedSupplier && (
                <Button variant="destructive" onClick={async () => {
                  if (!confirm(`Delete supplier ${selectedSupplier.name}? This cannot be undone.`)) return;
                  try {
                    await deleteSupplier.mutateAsync(selectedSupplier.id);
                    setSelectedSupplier(null);
                  } catch (e: any) {
                    toast.error(e?.message || "Failed to delete supplier");
                  }
                }}>
                  Delete
                </Button>
              )}
              <Button variant="outline" onClick={() => setSelectedSupplier(null)}>Close</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit supplier dialog */}
      <Dialog open={Boolean(editingSupplier)} onOpenChange={(open) => !open && setEditingSupplier(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit supplier</DialogTitle>
            <DialogDescription>Update supplier details.</DialogDescription>
          </DialogHeader>
          {editingSupplier && (
            <EditForm
              supplier={editingSupplier}
              pending={updateSupplier.isLoading}
              onCancel={() => setEditingSupplier(null)}
              onSubmit={async (payload) => {
                try {
                  await updateSupplier.mutateAsync({ id: editingSupplier.id, payload });
                } catch (e) {
                  // handled by mutation
                }
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SupplierDialog({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (payload: Record<string, unknown>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    code: "",
    name: "",
    contact_person: "",
    phone: "",
    email: "",
    tax_number: "",
    address: "",
    payment_terms_days: "30",
    opening_balance: "0",
  });

  function update(key: keyof typeof form, value: string) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          New supplier
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New supplier</DialogTitle>
          <DialogDescription>
            Payment terms decide when this vendor's invoices fall due.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!form.code.trim() || !form.name.trim()) {
              toast.error("Code and name are required");
              return;
            }
            onSubmit({
              code: form.code.trim().toUpperCase(),
              name: form.name.trim(),
              contact_person: form.contact_person.trim() || null,
              phone: form.phone.trim() || null,
              email: form.email.trim() || null,
              tax_number: form.tax_number.trim() || null,
              address: form.address.trim() || null,
              payment_terms_days: Number(form.payment_terms_days) || 0,
              opening_balance: Number(form.opening_balance) || 0,
            });
            setOpen(false);
            setForm({
              code: "",
              name: "",
              contact_person: "",
              phone: "",
              email: "",
              tax_number: "",
              address: "",
              payment_terms_days: "30",
              opening_balance: "0",
            });
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sup-code">Code</Label>
              <Input
                id="sup-code"
                value={form.code}
                onChange={(event) => update("code", event.target.value)}
                placeholder="SUP-001"
                maxLength={40}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sup-name">Name</Label>
              <Input
                id="sup-name"
                value={form.name}
                onChange={(event) => update("name", event.target.value)}
                placeholder="Metro Cash & Carry"
                maxLength={160}
                required
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sup-contact">Contact person</Label>
              <Input
                id="sup-contact"
                value={form.contact_person}
                onChange={(event) => update("contact_person", event.target.value)}
                maxLength={120}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sup-phone">Phone</Label>
              <Input
                id="sup-phone"
                value={form.phone}
                onChange={(event) => update("phone", event.target.value)}
                maxLength={40}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sup-email">Email</Label>
              <Input
                id="sup-email"
                type="email"
                value={form.email}
                onChange={(event) => update("email", event.target.value)}
                maxLength={255}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sup-tax">Tax number</Label>
              <Input
                id="sup-tax"
                value={form.tax_number}
                onChange={(event) => update("tax_number", event.target.value)}
                maxLength={60}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sup-address">Address</Label>
            <Textarea
              id="sup-address"
              value={form.address}
              onChange={(event) => update("address", event.target.value)}
              rows={2}
              maxLength={400}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sup-terms">Payment terms (days)</Label>
              <Input
                id="sup-terms"
                type="number"
                min="0"
                value={form.payment_terms_days}
                onChange={(event) => update("payment_terms_days", event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sup-balance">Opening balance</Label>
              <Input
                id="sup-balance"
                type="number"
                step="0.01"
                value={form.opening_balance}
                onChange={(event) => update("opening_balance", event.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Create supplier
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
