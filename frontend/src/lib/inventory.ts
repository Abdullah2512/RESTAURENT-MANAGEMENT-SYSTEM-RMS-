import type { Database } from "@/integrations/supabase/types";

export type Unit = Database["public"]["Tables"]["units"]["Row"];
export type ItemCategory = Database["public"]["Tables"]["item_categories"]["Row"];
export type InventoryItem = Database["public"]["Tables"]["inventory_items"]["Row"];
export type Supplier = Database["public"]["Tables"]["suppliers"]["Row"];
export type PurchaseOrder = Database["public"]["Tables"]["purchase_orders"]["Row"];
export type PurchaseOrderLine = Database["public"]["Tables"]["purchase_order_lines"]["Row"];
export type GoodsReceipt = Database["public"]["Tables"]["goods_receipts"]["Row"];
export type GoodsReceiptLine = Database["public"]["Tables"]["goods_receipt_lines"]["Row"];
export type StockOnHand = Database["public"]["Tables"]["stock_on_hand"]["Row"];
export type StockLedgerRow = Database["public"]["Tables"]["stock_ledger"]["Row"];
export type WastageEntry = Database["public"]["Tables"]["wastage_entries"]["Row"];

export type ItemKind = Database["public"]["Enums"]["item_kind"];
export type PoStatus = Database["public"]["Enums"]["po_status"];
export type GrnStatus = Database["public"]["Enums"]["grn_status"];
export type WastageStatus = Database["public"]["Enums"]["wastage_status"];

export const ITEM_KIND_LABELS: Record<ItemKind, string> = {
  RAW: "Raw material",
  SEMI_FINISHED: "Semi-finished",
  PACKAGING: "Packaging",
  CONSUMABLE: "Consumable",
};

export const PO_STATUS_LABELS: Record<PoStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  APPROVED: "Approved",
  PARTIALLY_RECEIVED: "Partially received",
  RECEIVED: "Received",
  CANCELLED: "Cancelled",
};

export const GRN_STATUS_LABELS: Record<GrnStatus, string> = {
  DRAFT: "Draft",
  POSTED: "Posted",
  CANCELLED: "Cancelled",
};

export const WASTAGE_REASONS = [
  "Expired",
  "Spoiled",
  "Damaged in storage",
  "Preparation error",
  "Customer return",
  "Spillage",
  "Theft or loss",
] as const;

/** Tone class for a status pill, kept on semantic tokens. */
export function statusTone(status: string): string {
  switch (status) {
    case "APPROVED":
    case "POSTED":
    case "RECEIVED":
      return "bg-success/15 text-success border-success/25";
    case "SUBMITTED":
    case "PARTIALLY_RECEIVED":
    case "PENDING":
      return "bg-warning/18 text-warning border-warning/25";
    case "CANCELLED":
    case "REJECTED":
      return "bg-destructive/15 text-destructive border-destructive/25";
    default:
      return "bg-secondary text-secondary-foreground border-border";
  }
}

export function formatQuantity(value: number | string | null | undefined): string {
  const numeric = Number(value ?? 0);
  return numeric.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
}

export function formatMoney(
  value: number | string | null | undefined,
  symbol = "Rs",
  decimals = 2,
): string {
  const numeric = Number(value ?? 0);
  return `${symbol} ${numeric.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
