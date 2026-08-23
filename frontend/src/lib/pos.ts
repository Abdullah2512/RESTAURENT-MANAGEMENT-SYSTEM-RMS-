import type { Database } from "@/integrations/supabase/types";

export type MenuCategory = Database["public"]["Tables"]["menu_categories"]["Row"];
export type MenuItem = Database["public"]["Tables"]["menu_items"]["Row"];
export type DiningTable = Database["public"]["Tables"]["dining_tables"]["Row"];
export type Order = Database["public"]["Tables"]["orders"]["Row"];
export type OrderItem = Database["public"]["Tables"]["order_items"]["Row"];
export type Payment = Database["public"]["Tables"]["payments"]["Row"];

export type KitchenStation = Database["public"]["Enums"]["kitchen_station"];
export type TableStatus = Database["public"]["Enums"]["table_status"];
export type OrderType = Database["public"]["Enums"]["order_type"];
export type OrderStatus = Database["public"]["Enums"]["order_status"];
export type OrderItemStatus = Database["public"]["Enums"]["order_item_status"];
export type PaymentMethod = Database["public"]["Enums"]["payment_method"];

export const STATIONS: KitchenStation[] = ["KITCHEN", "GRILL", "BAR", "BAKERY", "DESSERT"];

export const STATION_LABELS: Record<KitchenStation, string> = {
  KITCHEN: "Kitchen",
  GRILL: "Grill",
  BAR: "Bar",
  BAKERY: "Bakery",
  DESSERT: "Dessert",
};

export const TABLE_STATUS_LABELS: Record<TableStatus, string> = {
  FREE: "Free",
  SEATED: "Seated",
  BILLED: "Billed",
  CLEANING: "Cleaning",
  RESERVED: "Reserved",
};

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  DINE_IN: "Dine-in",
  TAKEAWAY: "Takeaway",
  DELIVERY: "Delivery",
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  OPEN: "Open",
  SENT: "Sent to kitchen",
  PREPARING: "Preparing",
  READY: "Ready",
  SERVED: "Served",
  PAID: "Paid",
  VOID: "Void",
};

export const ORDER_ITEM_STATUS_LABELS: Record<OrderItemStatus, string> = {
  NEW: "New",
  PREPARING: "Preparing",
  READY: "Ready",
  SERVED: "Served",
  VOID: "Void",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  CARD: "Card",
  WALLET: "Wallet",
  BANK_TRANSFER: "Bank transfer",
  CREDIT: "Credit",
};

/** Tone class for POS/KDS status pills, on semantic tokens only. */
export function posTone(status: string): string {
  switch (status) {
    case "READY":
    case "PAID":
    case "FREE":
      return "bg-success/15 text-success border-success/25";
    case "PREPARING":
    case "SENT":
    case "SEATED":
    case "BILLED":
      return "bg-warning/18 text-warning border-warning/25";
    case "VOID":
      return "bg-destructive/15 text-destructive border-destructive/25";
    default:
      return "bg-secondary text-secondary-foreground border-border";
  }
}

/** Minutes elapsed since an ISO timestamp, floored at 0. */
export function minutesSince(iso: string | null | undefined): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
}

export function formatClock(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}
