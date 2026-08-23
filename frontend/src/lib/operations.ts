import type { Database } from "@/integrations/supabase/types";

export type Recipe = Database["public"]["Tables"]["recipes"]["Row"];
export type RecipeLine = Database["public"]["Tables"]["recipe_lines"]["Row"];
export type ProductionBatch = Database["public"]["Tables"]["production_batches"]["Row"];
export type Reservation = Database["public"]["Tables"]["reservations"]["Row"];
export type DeliveryRider = Database["public"]["Tables"]["delivery_riders"]["Row"];
export type DeliveryAssignment = Database["public"]["Tables"]["delivery_assignments"]["Row"];
export type ExpenseCategory = Database["public"]["Tables"]["expense_categories"]["Row"];
export type Expense = Database["public"]["Tables"]["expenses"]["Row"];

export type ReservationStatus = Database["public"]["Enums"]["reservation_status"];
export type DeliveryStatus = Database["public"]["Enums"]["delivery_status"];
export type ExpenseStatus = Database["public"]["Enums"]["expense_status"];
export type ProductionStatus = Database["public"]["Enums"]["production_status"];

export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  BOOKED: "Booked",
  SEATED: "Seated",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NO_SHOW: "No-show",
};

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  ASSIGNED: "Assigned",
  PICKED_UP: "Picked up",
  DELIVERED: "Delivered",
  FAILED: "Failed",
};

export const EXPENSE_STATUS_LABELS: Record<ExpenseStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

export const PRODUCTION_STATUS_LABELS: Record<ProductionStatus, string> = {
  DRAFT: "Draft",
  POSTED: "Posted",
  CANCELLED: "Cancelled",
};

/** Tone class for the newer operational statuses, on semantic tokens only. */
export function opsTone(status: string): string {
  switch (status) {
    case "APPROVED":
    case "POSTED":
    case "DELIVERED":
    case "COMPLETED":
      return "bg-success/15 text-success border-success/25";
    case "PENDING":
    case "BOOKED":
    case "ASSIGNED":
    case "PICKED_UP":
    case "SEATED":
      return "bg-warning/18 text-warning border-warning/25";
    case "REJECTED":
    case "CANCELLED":
    case "FAILED":
    case "NO_SHOW":
      return "bg-destructive/15 text-destructive border-destructive/25";
    default:
      return "bg-secondary text-secondary-foreground border-border";
  }
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** ISO string usable as a value for <input type="datetime-local">. */
export function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** Plate cost roll-up for a recipe from its ingredient lines. */
export function recipeCost(
  recipe: Recipe,
  lines: RecipeLine[],
  costOf: (itemId: string) => number,
): { ingredient: number; total: number; perYield: number } {
  const ingredient = lines.reduce((sum, line) => {
    const loss = Number(line.loss_percent ?? 0);
    const effective = Number(line.quantity) / (1 - loss / 100);
    return sum + effective * costOf(line.item_id);
  }, 0);
  const total = ingredient + Number(recipe.labour_cost ?? 0) + Number(recipe.overhead_cost ?? 0);
  const yieldQty = Number(recipe.yield_quantity ?? 1) || 1;
  return { ingredient, total, perYield: total / yieldQty };
}
