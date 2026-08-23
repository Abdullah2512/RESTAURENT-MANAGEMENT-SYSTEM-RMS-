import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import type { Supplier } from "@/lib/inventory";

export default function EditForm({
  supplier,
  pending,
  onCancel,
  onSubmit,
}: {
  supplier: Supplier;
  pending: boolean;
  onCancel: () => void;
  onSubmit: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState({
    code: supplier.code || "",
    name: supplier.name || "",
    contact_person: supplier.contact_person || "",
    phone: supplier.phone || "",
    email: supplier.email || "",
    tax_number: supplier.tax_number || "",
    address: supplier.address || "",
    payment_terms_days: String(supplier.payment_terms_days ?? 30),
    opening_balance: String(supplier.opening_balance ?? 0),
  });

  function update(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!form.code.trim() || !form.name.trim()) {
          toast.error("Code and name are required");
          return;
        }
        await onSubmit({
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
      }}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="sup-code">Code</Label>
          <Input id="sup-code" value={form.code} onChange={(ev) => update("code", ev.target.value)} maxLength={40} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sup-name">Name</Label>
          <Input id="sup-name" value={form.name} onChange={(ev) => update("name", ev.target.value)} maxLength={160} required />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="sup-contact">Contact person</Label>
          <Input id="sup-contact" value={form.contact_person} onChange={(ev) => update("contact_person", ev.target.value)} maxLength={120} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sup-phone">Phone</Label>
          <Input id="sup-phone" value={form.phone} onChange={(ev) => update("phone", ev.target.value)} maxLength={40} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="sup-email">Email</Label>
          <Input id="sup-email" type="email" value={form.email} onChange={(ev) => update("email", ev.target.value)} maxLength={255} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sup-tax">Tax number</Label>
          <Input id="sup-tax" value={form.tax_number} onChange={(ev) => update("tax_number", ev.target.value)} maxLength={60} />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="sup-address">Address</Label>
        <Textarea id="sup-address" value={form.address} onChange={(ev) => update("address", ev.target.value)} rows={2} maxLength={400} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="sup-terms">Payment terms (days)</Label>
          <Input id="sup-terms" type="number" min="0" value={form.payment_terms_days} onChange={(ev) => update("payment_terms_days", ev.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sup-balance">Opening balance</Label>
          <Input id="sup-balance" type="number" step="0.01" value={form.opening_balance} onChange={(ev) => update("opening_balance", ev.target.value)} />
        </div>
      </div>

      <DialogFooter>
        <div className="flex gap-2 justify-end w-full">
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button type="submit" disabled={pending}>{pending ? <Loader2 className="size-4 animate-spin" /> : "Update supplier"}</Button>
        </div>
      </DialogFooter>
    </form>
  );
}
