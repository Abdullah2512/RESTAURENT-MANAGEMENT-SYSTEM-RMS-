import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save, Settings2, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Restaurant Settings — Synexus RMS" },
      {
        name: "description",
        content:
          "Configure tax, service charge, currency display, document numbering and which service channels your restaurant runs.",
      },
      { property: "og:title", content: "Restaurant Settings — Synexus RMS" },
      {
        property: "og:description",
        content: "Tax, service charge, numbering and service channels.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsPage,
});

const settingsSchema = z.object({
  currency_symbol: z.string().trim().min(1, "Currency symbol is required").max(6),
  decimal_places: z.coerce.number().int().min(0).max(4),
  default_tax_percent: z.coerce.number().min(0).max(100),
  service_charge_percent: z.coerce.number().min(0).max(100),
  prices_include_tax: z.boolean(),
  invoice_prefix: z.string().trim().min(1, "Invoice prefix is required").max(12),
  order_prefix: z.string().trim().min(1, "Order prefix is required").max(12),
  low_stock_alerts: z.boolean(),
  enable_dine_in: z.boolean(),
  enable_takeaway: z.boolean(),
  enable_delivery: z.boolean(),
});

type SettingsForm = z.infer<typeof settingsSchema>;

const DEFAULTS: SettingsForm = {
  currency_symbol: "$",
  decimal_places: 2,
  default_tax_percent: 0,
  service_charge_percent: 0,
  prices_include_tax: false,
  invoice_prefix: "INV",
  order_prefix: "ORD",
  low_stock_alerts: true,
  enable_dine_in: true,
  enable_takeaway: true,
  enable_delivery: false,
};

function SettingsPage() {
  const { can, company } = useAuth();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<SettingsForm>(DEFAULTS);

  const settingsQuery = useQuery({
    queryKey: ["restaurant-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("restaurant_settings")
        .select("*")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: can("settings.view"),
  });

  useEffect(() => {
    const row = settingsQuery.data;
    if (!row) return;
    setForm({
      currency_symbol: row.currency_symbol,
      decimal_places: row.decimal_places,
      default_tax_percent: Number(row.default_tax_percent),
      service_charge_percent: Number(row.service_charge_percent),
      prices_include_tax: row.prices_include_tax,
      invoice_prefix: row.invoice_prefix,
      order_prefix: row.order_prefix,
      low_stock_alerts: row.low_stock_alerts,
      enable_dine_in: row.enable_dine_in,
      enable_takeaway: row.enable_takeaway,
      enable_delivery: row.enable_delivery,
    });
  }, [settingsQuery.data]);

  const save = useMutation({
    mutationFn: async (values: SettingsForm) => {
      const existingId = settingsQuery.data?.id;
      if (existingId) {
        const { error } = await supabase
          .from("restaurant_settings")
          .update(values)
          .eq("id", existingId);
        if (error) throw error;
        return;
      }
      const companyId = company?.id;
      if (!companyId) throw new Error("No company is linked to your profile yet.");
      const { error } = await supabase
        .from("restaurant_settings")
        .insert({ ...values, company_id: companyId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Settings saved");
      void queryClient.invalidateQueries({ queryKey: ["restaurant-settings"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!can("settings.view")) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view settings"
        body="Your roles don't include the settings.view permission."
      />
    );
  }

  const readOnly = !can("settings.edit");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        icon={Settings2}
        title="Restaurant settings"
        subtitle="These values drive tax, service charge, currency display and document numbering across POS and finance."
      />

      {settingsQuery.isLoading ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (
        <form
          className="surface-card space-y-7 p-6"
          onSubmit={(event) => {
            event.preventDefault();
            const result = settingsSchema.safeParse(form);
            if (!result.success) {
              toast.error(result.error.issues[0]?.message ?? "Check your values");
              return;
            }
            save.mutate(result.data);
          }}
        >
          <fieldset disabled={readOnly} className="space-y-7">
            <section className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="currency_symbol">Currency symbol</Label>
                <Input
                  id="currency_symbol"
                  value={form.currency_symbol}
                  maxLength={6}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      currency_symbol: event.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="decimal_places">Decimal places</Label>
                <Input
                  id="decimal_places"
                  type="number"
                  min={0}
                  max={4}
                  value={form.decimal_places}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      decimal_places: Number.isNaN(event.target.valueAsNumber)
                        ? 0
                        : event.target.valueAsNumber,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="default_tax_percent">Default tax (%)</Label>
                <Input
                  id="default_tax_percent"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={form.default_tax_percent}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      default_tax_percent: Number.isNaN(event.target.valueAsNumber)
                        ? 0
                        : event.target.valueAsNumber,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="service_charge_percent">Service charge (%)</Label>
                <Input
                  id="service_charge_percent"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={form.service_charge_percent}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      service_charge_percent: Number.isNaN(event.target.valueAsNumber)
                        ? 0
                        : event.target.valueAsNumber,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="invoice_prefix">Invoice prefix</Label>
                <Input
                  id="invoice_prefix"
                  value={form.invoice_prefix}
                  maxLength={12}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      invoice_prefix: event.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="order_prefix">Order prefix</Label>
                <Input
                  id="order_prefix"
                  value={form.order_prefix}
                  maxLength={12}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      order_prefix: event.target.value,
                    }))
                  }
                />
              </div>
            </section>

            <section className="space-y-4 border-t border-border pt-6">
              <h2 className="font-display text-sm font-bold">Behaviour</h2>
              <ToggleRow
                id="prices_include_tax"
                label="Menu prices include tax"
                description="When on, tax is extracted from the price instead of added on top."
                checked={form.prices_include_tax}
                onChange={(checked) =>
                  setForm((previous) => ({ ...previous, prices_include_tax: checked }))
                }
              />
              <ToggleRow
                id="low_stock_alerts"
                label="Low stock alerts"
                description="Warn when an item drops below its reorder level."
                checked={form.low_stock_alerts}
                onChange={(checked) =>
                  setForm((previous) => ({ ...previous, low_stock_alerts: checked }))
                }
              />
            </section>

            <section className="space-y-4 border-t border-border pt-6">
              <h2 className="font-display text-sm font-bold">Service channels</h2>
              <ToggleRow
                id="enable_dine_in"
                label="Dine-in"
                description="Table service with floor plan and table-linked orders."
                checked={form.enable_dine_in}
                onChange={(checked) =>
                  setForm((previous) => ({ ...previous, enable_dine_in: checked }))
                }
              />
              <ToggleRow
                id="enable_takeaway"
                label="Takeaway"
                description="Counter orders collected by the customer."
                checked={form.enable_takeaway}
                onChange={(checked) =>
                  setForm((previous) => ({ ...previous, enable_takeaway: checked }))
                }
              />
              <ToggleRow
                id="enable_delivery"
                label="Delivery"
                description="Rider dispatch, delivery zones and third-party channels."
                checked={form.enable_delivery}
                onChange={(checked) =>
                  setForm((previous) => ({ ...previous, enable_delivery: checked }))
                }
              />
            </section>
          </fieldset>

          {readOnly ? (
            <p className="text-sm text-muted-foreground">
              You have read-only access to settings.
            </p>
          ) : (
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" />
              )}
              Save settings
            </Button>
          )}
        </form>
      )}
    </div>
  );
}

function ToggleRow({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <Label htmlFor={id} className="font-medium">
          {label}
        </Label>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
