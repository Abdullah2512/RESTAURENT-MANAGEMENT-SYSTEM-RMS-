import type { Database } from "@/integrations/supabase/types";

export type Account = Database["public"]["Tables"]["chart_of_accounts"]["Row"];
export type JournalEntry = Database["public"]["Tables"]["journal_entries"]["Row"];
export type JournalLine = Database["public"]["Tables"]["journal_entry_lines"]["Row"];

export type AccountType = Database["public"]["Enums"]["account_type"];
export type JournalStatus = Database["public"]["Enums"]["journal_status"];

export const ACCOUNT_TYPES: AccountType[] = [
  "ASSET",
  "LIABILITY",
  "EQUITY",
  "INCOME",
  "EXPENSE",
];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  ASSET: "Asset",
  LIABILITY: "Liability",
  EQUITY: "Equity",
  INCOME: "Income",
  EXPENSE: "Expense",
};

export const JOURNAL_STATUS_LABELS: Record<JournalStatus, string> = {
  DRAFT: "Draft",
  POSTED: "Posted",
  VOID: "Void",
};

export const JOURNAL_SOURCE_LABELS: Record<string, string> = {
  MANUAL: "Manual voucher",
  SALE: "POS settlement",
  EXPENSE: "Expense approval",
  PURCHASE: "Purchase",
};

/** Debit-positive account types; used for balance presentation. */
export function isDebitNormal(type: AccountType): boolean {
  return type === "ASSET" || type === "EXPENSE";
}

/** Signed balance of an account given its type and raw debit/credit totals. */
export function accountBalance(
  type: AccountType,
  debit: number,
  credit: number,
): number {
  return isDebitNormal(type) ? debit - credit : credit - debit;
}
