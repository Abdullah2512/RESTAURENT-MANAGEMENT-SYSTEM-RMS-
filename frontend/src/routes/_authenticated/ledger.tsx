import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, Download, Plus, ScrollText, ShieldOff, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatDate, formatMoney, statusTone } from "@/lib/inventory";
import {
  ACCOUNT_TYPE_LABELS,
  ACCOUNT_TYPES,
  JOURNAL_SOURCE_LABELS,
  JOURNAL_STATUS_LABELS,
  accountBalance,
  type Account,
  type AccountType,
  type JournalEntry,
  type JournalLine,
} from "@/lib/accounting";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/ledger")({
  head: () => ({
    meta: [
      { title: "Finance & Ledger — Synexus RMS" },
      {
        name: "description",
        content:
          "Chart of accounts, double-entry journal vouchers, trial balance and automatic postings from sales and expenses.",
      },
      { property: "og:title", content: "Finance & Ledger — Synexus RMS" },
      {
        property: "og:description",
        content: "Chart of accounts, journal vouchers and trial balance.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LedgerPage,
});

interface DraftLine {
  account_id: string;
  description: string;
  debit: string;
  credit: string;
}

const EMPTY_LINE: DraftLine = { account_id: "", description: "", debit: "", credit: "" };

function LedgerPage() {
  const { can, isAdmin, company, profile, branches } = useAuth();
  const branchId = profile?.default_branch_id ?? branches[0]?.id ?? null;
  const queryClient = useQueryClient();

  const canView = isAdmin || can("journal_entry.view");
  const canPost = isAdmin || can("journal_entry.create");

  const [entryOpen, setEntryOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [selected, setSelected] = useState<JournalEntry | null>(null);
  const [memo, setMemo] = useState("");
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lines, setLines] = useState<DraftLine[]>([{ ...EMPTY_LINE }, { ...EMPTY_LINE }]);
  const [accountForm, setAccountForm] = useState({ code: "", name: "", type: "EXPENSE" as AccountType });
  const [from, setFrom] = useState(() => {
    const start = new Date();
    start.setDate(1);
    return start.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [sourceFilter, setSourceFilter] = useState<string>("ALL");

  const accountsQuery = useQuery({
    queryKey: ["chart-of-accounts"],
    queryFn: async (): Promise<Account[]> => {
      const { data, error } = await supabase
        .from("chart_of_accounts")
        .select("*")
        .order("code");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const entriesQuery = useQuery({
    queryKey: ["journal-entries", from, to],
    queryFn: async (): Promise<JournalEntry[]> => {
      const { data, error } = await supabase
        .from("journal_entries")
        .select("*")
        .gte("entry_date", from)
        .lte("entry_date", to)
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const allLinesQuery = useQuery({
    queryKey: ["journal-lines-all"],
    queryFn: async (): Promise<JournalLine[]> => {
      const { data, error } = await supabase
        .from("journal_entry_lines")
        .select("*")
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const selectedLinesQuery = useQuery({
    queryKey: ["journal-lines", selected?.id],
    queryFn: async (): Promise<JournalLine[]> => {
      const { data, error } = await supabase
        .from("journal_entry_lines")
        .select("*")
        .eq("journal_entry_id", selected!.id)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
    enabled: Boolean(selected?.id),
  });

  const accounts = accountsQuery.data ?? [];
  const entries = entriesQuery.data ?? [];
  const postedIds = useMemo(
    () => new Set(entries.filter((entry) => entry.status === "POSTED").map((entry) => entry.id)),
    [entries],
  );

  const trial = useMemo(() => {
    const totals = new Map<string, { debit: number; credit: number }>();
    for (const line of allLinesQuery.data ?? []) {
      if (!postedIds.has(line.journal_entry_id)) continue;
      const current = totals.get(line.account_id) ?? { debit: 0, credit: 0 };
      totals.set(line.account_id, {
        debit: current.debit + Number(line.debit),
        credit: current.credit + Number(line.credit),
      });
    }
    const rows = accounts
      .map((account) => {
        const value = totals.get(account.id) ?? { debit: 0, credit: 0 };
        return {
          account,
          debit: value.debit,
          credit: value.credit,
          balance: accountBalance(account.type, value.debit, value.credit),
        };
      })
      .filter((row) => row.debit !== 0 || row.credit !== 0);
    return {
      rows,
      debit: rows.reduce((sum, row) => sum + row.debit, 0),
      credit: rows.reduce((sum, row) => sum + row.credit, 0),
    };
  }, [accounts, allLinesQuery.data, postedIds]);

  const visibleEntries = useMemo(
    () =>
      sourceFilter === "ALL"
        ? entries
        : entries.filter((entry) => entry.source_type === sourceFilter),
    [entries, sourceFilter],
  );

  const sources = useMemo(
    () => Array.from(new Set(entries.map((entry) => entry.source_type))).sort(),
    [entries],
  );

  /** Income statement + balance sheet built from the posted trial balance. */
  const statements = useMemo(() => {
    const bucket = (type: AccountType) =>
      trial.rows
        .filter((row) => row.account.type === type)
        .map((row) => ({ account: row.account, amount: row.balance }))
        .filter((row) => Math.abs(row.amount) > 0.004);

    const income = bucket("INCOME");
    const expense = bucket("EXPENSE");
    const asset = bucket("ASSET");
    const liability = bucket("LIABILITY");
    const equity = bucket("EQUITY");

    const sum = (rows: { amount: number }[]) => rows.reduce((total, row) => total + row.amount, 0);
    const revenue = sum(income);
    const costs = sum(expense);
    const netProfit = revenue - costs;

    return {
      income,
      expense,
      asset,
      liability,
      equity,
      revenue,
      costs,
      netProfit,
      margin: revenue > 0 ? (netProfit / revenue) * 100 : 0,
      assets: sum(asset),
      liabilities: sum(liability),
      equityTotal: sum(equity) + netProfit,
    };
  }, [trial.rows]);


  /** Download the filtered journal as CSV for the accountant. */
  const exportCsv = () => {
    const rows = [
      ["Voucher", "Date", "Source", "Memo", "Status"],
      ...visibleEntries.map((entry) => [
        entry.entry_number,
        entry.entry_date,
        JOURNAL_SOURCE_LABELS[entry.source_type] ?? entry.source_type,
        entry.memo,
        JOURNAL_STATUS_LABELS[entry.status],
      ]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `journal-${from}-to-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const draftTotals = useMemo(() => {
    const debit = lines.reduce((sum, line) => sum + (Number(line.debit) || 0), 0);
    const credit = lines.reduce((sum, line) => sum + (Number(line.credit) || 0), 0);
    return { debit, credit, balanced: Math.abs(debit - credit) < 0.005 && debit > 0 };
  }, [lines]);

  const createEntry = useMutation({
    mutationFn: async () => {
      if (!company) throw new Error("No company context");
      const usable = lines.filter(
        (line) => line.account_id && ((Number(line.debit) || 0) > 0 || (Number(line.credit) || 0) > 0),
      );
      if (usable.length < 2) throw new Error("Add at least two lines");
      if (!draftTotals.balanced) throw new Error("Debits and credits must match");

      const { data: entry, error } = await supabase
        .from("journal_entries")
        .insert({
          company_id: company.id,
          branch_id: branchId,
          entry_number: "",
          entry_date: entryDate,
          memo,
          source_type: "MANUAL",
        })
        .select()
        .single();
      if (error) throw error;

      const { error: lineError } = await supabase.from("journal_entry_lines").insert(
        usable.map((line) => ({
          company_id: company.id,
          journal_entry_id: entry.id,
          account_id: line.account_id,
          description: line.description || null,
          debit: Number(line.debit) || 0,
          credit: Number(line.credit) || 0,
        })),
      );
      if (lineError) throw lineError;

      const { error: postError } = await supabase
        .from("journal_entries")
        .update({ status: "POSTED" })
        .eq("id", entry.id);
      if (postError) throw postError;
      return entry;
    },
    onSuccess: (entry) => {
      toast.success(`Voucher ${entry.entry_number} posted`);
      setEntryOpen(false);
      setMemo("");
      setLines([{ ...EMPTY_LINE }, { ...EMPTY_LINE }]);
      queryClient.invalidateQueries({ queryKey: ["journal-entries"] });
      queryClient.invalidateQueries({ queryKey: ["journal-lines-all"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const createAccount = useMutation({
    mutationFn: async () => {
      if (!company) throw new Error("No company context");
      if (!accountForm.code.trim() || !accountForm.name.trim()) {
        throw new Error("Code and name are required");
      }
      const { error } = await supabase.from("chart_of_accounts").insert({
        company_id: company.id,
        code: accountForm.code.trim(),
        name: accountForm.name.trim(),
        type: accountForm.type,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Account added");
      setAccountOpen(false);
      setAccountForm({ code: "", name: "", type: "EXPENSE" });
      queryClient.invalidateQueries({ queryKey: ["chart-of-accounts"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view the ledger"
        body="Your roles don't include the journal_entry.view permission."
      />
    );
  }

  const accountName = (id: string) => {
    const account = accounts.find((row) => row.id === id);
    return account ? `${account.code} · ${account.name}` : "—";
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        icon={ScrollText}
        title="Finance & Ledger"
        subtitle="Double-entry accounting. Sales settlements and approved expenses post here automatically."
        action={
          canPost ? (
            <Button onClick={() => setEntryOpen(true)}>
              <Plus className="mr-2 size-4" />
              New voucher
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Posted vouchers"
          value={entries.filter((entry) => entry.status === "POSTED").length}
          icon={BookOpen}
          tone="primary"
          loading={entriesQuery.isLoading}
        />
        <StatCard
          label="Total debits"
          value={formatMoney(trial.debit)}
          icon={ScrollText}
          loading={allLinesQuery.isLoading}
        />
        <StatCard
          label="Total credits"
          value={formatMoney(trial.credit)}
          icon={ScrollText}
          tone={Math.abs(trial.debit - trial.credit) < 0.01 ? "success" : "warning"}
          hint={
            Math.abs(trial.debit - trial.credit) < 0.01
              ? "Books are in balance"
              : "Books are out of balance"
          }
          loading={allLinesQuery.isLoading}
        />
      </div>

      <div className="surface-card flex flex-wrap items-end gap-3 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="period-from">From</Label>
          <Input
            id="period-from"
            type="date"
            value={from}
            max={to}
            onChange={(event) => setFrom(event.target.value)}
            className="w-40"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="period-to">To</Label>
          <Input
            id="period-to"
            type="date"
            value={to}
            min={from}
            onChange={(event) => setTo(event.target.value)}
            className="w-40"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="period-source">Source</Label>
          <Select value={sourceFilter} onValueChange={setSourceFilter}>
            <SelectTrigger id="period-source" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All sources</SelectItem>
              {sources.map((source) => (
                <SelectItem key={source} value={source}>
                  {JOURNAL_SOURCE_LABELS[source] ?? source}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={visibleEntries.length === 0}>
          <Download className="mr-2 size-4" />
          Export CSV
        </Button>
      </div>

      <Tabs defaultValue="journal">
        <TabsList>
          <TabsTrigger value="journal">Journal</TabsTrigger>
          <TabsTrigger value="trial">Trial balance</TabsTrigger>
          <TabsTrigger value="statements">Statements</TabsTrigger>
          <TabsTrigger value="accounts">Chart of accounts</TabsTrigger>
        </TabsList>

        <TabsContent value="journal" className="mt-4">
          {entriesQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : visibleEntries.length === 0 ? (
            <EmptyState
              icon={ScrollText}
              title="No journal entries for this period"
              body="Settle an order or approve an expense and the matching voucher appears here."
            />
          ) : (
            <div className="surface-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Voucher</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Memo</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {visibleEntries.map((entry) => (
                    <tr key={entry.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3 font-medium">{entry.entry_number}</td>
                      <td className="px-4 py-3">{formatDate(entry.entry_date)}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {JOURNAL_SOURCE_LABELS[entry.source_type] ?? entry.source_type}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3">{entry.memo}</td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2 py-0.5 text-xs",
                            statusTone(entry.status),
                          )}
                        >
                          {JOURNAL_STATUS_LABELS[entry.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => setSelected(entry)}>
                          Lines
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="trial" className="mt-4">
          {allLinesQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : trial.rows.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="Nothing posted yet"
              body="The trial balance builds itself from posted vouchers."
            />
          ) : (
            <div className="surface-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Account</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Debit</th>
                    <th className="px-4 py-3 text-right">Credit</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {trial.rows.map((row) => (
                    <tr key={row.account.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3">
                        {row.account.code} · {row.account.name}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {ACCOUNT_TYPE_LABELS[row.account.type]}
                      </td>
                      <td className="stat-tabular px-4 py-3 text-right">{formatMoney(row.debit)}</td>
                      <td className="stat-tabular px-4 py-3 text-right">{formatMoney(row.credit)}</td>
                      <td className="stat-tabular px-4 py-3 text-right font-medium">
                        {formatMoney(row.balance)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-secondary/40 font-medium">
                    <td className="px-4 py-3" colSpan={2}>
                      Totals
                    </td>
                    <td className="stat-tabular px-4 py-3 text-right">{formatMoney(trial.debit)}</td>
                    <td className="stat-tabular px-4 py-3 text-right">{formatMoney(trial.credit)}</td>
                    <td className="px-4 py-3" />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="statements" className="mt-4 space-y-4">
          {allLinesQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : trial.rows.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No financials for this period"
              body="Post a voucher, settle a sale or approve an expense to build the statements."
            />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="surface-card p-4">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Profit &amp; loss
                </h2>
                <dl className="mt-3 space-y-1.5 text-sm">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">Revenue</p>
                  {statements.income.map((row) => (
                    <div key={row.account.id} className="flex justify-between gap-3">
                      <dt className="min-w-0 truncate">{row.account.name}</dt>
                      <dd className="stat-tabular">{formatMoney(row.amount)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-border pt-1.5 font-medium">
                    <dt>Total revenue</dt>
                    <dd className="stat-tabular">{formatMoney(statements.revenue)}</dd>
                  </div>

                  <p className="pt-3 text-xs uppercase tracking-wide text-muted-foreground">
                    Costs &amp; expenses
                  </p>
                  {statements.expense.map((row) => (
                    <div key={row.account.id} className="flex justify-between gap-3">
                      <dt className="min-w-0 truncate">{row.account.name}</dt>
                      <dd className="stat-tabular">{formatMoney(row.amount)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-border pt-1.5 font-medium">
                    <dt>Total costs</dt>
                    <dd className="stat-tabular">{formatMoney(statements.costs)}</dd>
                  </div>

                  <div className="mt-3 flex justify-between gap-3 rounded-lg bg-secondary/50 px-3 py-2 font-semibold">
                    <dt>Net {statements.netProfit >= 0 ? "profit" : "loss"}</dt>
                    <dd
                      className={cn(
                        "stat-tabular",
                        statements.netProfit >= 0 ? "text-success" : "text-destructive",
                      )}
                    >
                      {formatMoney(statements.netProfit)}
                    </dd>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Net margin {statements.margin.toFixed(1)}% of revenue
                  </p>
                </dl>
              </div>

              <div className="surface-card p-4">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Balance sheet
                </h2>
                <dl className="mt-3 space-y-1.5 text-sm">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">Assets</p>
                  {statements.asset.map((row) => (
                    <div key={row.account.id} className="flex justify-between gap-3">
                      <dt className="min-w-0 truncate">{row.account.name}</dt>
                      <dd className="stat-tabular">{formatMoney(row.amount)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-border pt-1.5 font-medium">
                    <dt>Total assets</dt>
                    <dd className="stat-tabular">{formatMoney(statements.assets)}</dd>
                  </div>

                  <p className="pt-3 text-xs uppercase tracking-wide text-muted-foreground">
                    Liabilities
                  </p>
                  {statements.liability.length === 0 ? (
                    <p className="text-muted-foreground">None recorded</p>
                  ) : (
                    statements.liability.map((row) => (
                      <div key={row.account.id} className="flex justify-between gap-3">
                        <dt className="min-w-0 truncate">{row.account.name}</dt>
                        <dd className="stat-tabular">{formatMoney(row.amount)}</dd>
                      </div>
                    ))
                  )}

                  <p className="pt-3 text-xs uppercase tracking-wide text-muted-foreground">
                    Equity
                  </p>
                  {statements.equity.map((row) => (
                    <div key={row.account.id} className="flex justify-between gap-3">
                      <dt className="min-w-0 truncate">{row.account.name}</dt>
                      <dd className="stat-tabular">{formatMoney(row.amount)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3">
                    <dt>Retained result for period</dt>
                    <dd className="stat-tabular">{formatMoney(statements.netProfit)}</dd>
                  </div>

                  <div className="mt-3 flex justify-between gap-3 rounded-lg bg-secondary/50 px-3 py-2 font-semibold">
                    <dt>Liabilities + equity</dt>
                    <dd className="stat-tabular">
                      {formatMoney(statements.liabilities + statements.equityTotal)}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}
        </TabsContent>


        <TabsContent value="accounts" className="mt-4 space-y-3">
          {canPost && (
            <Button variant="outline" size="sm" onClick={() => setAccountOpen(true)}>
              <Plus className="mr-2 size-4" />
              Add account
            </Button>
          )}
          {accountsQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <div className="surface-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Account</th>
                    <th className="px-4 py-3">Type</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((account) => (
                    <tr key={account.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3 font-medium">{account.code}</td>
                      <td className="px-4 py-3">{account.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {ACCOUNT_TYPE_LABELS[account.type]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* New voucher */}
      <Dialog open={entryOpen} onOpenChange={setEntryOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>New journal voucher</DialogTitle>
            <DialogDescription>
              Debits must equal credits before the voucher can post.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="entry-date">Date</Label>
                <Input
                  id="entry-date"
                  type="date"
                  value={entryDate}
                  onChange={(event) => setEntryDate(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="entry-memo">Memo</Label>
                <Input
                  id="entry-memo"
                  value={memo}
                  onChange={(event) => setMemo(event.target.value)}
                  placeholder="Owner cash injection"
                />
              </div>
            </div>

            <div className="space-y-2">
              {lines.map((line, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[1.6fr_1fr_1fr_auto]">
                  <Select
                    value={line.account_id}
                    onValueChange={(value) =>
                      setLines((current) =>
                        current.map((row, i) => (i === index ? { ...row, account_id: value } : row)),
                      )
                    }
                  >
                    <SelectTrigger aria-label={`Account for line ${index + 1}`}>
                      <SelectValue placeholder="Account" />
                    </SelectTrigger>
                    <SelectContent>
                      {accounts.map((account) => (
                        <SelectItem key={account.id} value={account.id}>
                          {account.code} · {account.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    inputMode="decimal"
                    placeholder="Debit"
                    value={line.debit}
                    onChange={(event) =>
                      setLines((current) =>
                        current.map((row, i) =>
                          i === index ? { ...row, debit: event.target.value, credit: "" } : row,
                        ),
                      )
                    }
                  />
                  <Input
                    inputMode="decimal"
                    placeholder="Credit"
                    value={line.credit}
                    onChange={(event) =>
                      setLines((current) =>
                        current.map((row, i) =>
                          i === index ? { ...row, credit: event.target.value, debit: "" } : row,
                        ),
                      )
                    }
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove line ${index + 1}`}
                    onClick={() =>
                      setLines((current) =>
                        current.length > 2 ? current.filter((_, i) => i !== index) : current,
                      )
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLines((current) => [...current, { ...EMPTY_LINE }])}
              >
                <Plus className="mr-2 size-4" />
                Add line
              </Button>
            </div>

            <div className="flex justify-between rounded-lg bg-secondary/50 px-3 py-2 text-sm">
              <span>Debits {formatMoney(draftTotals.debit)}</span>
              <span>Credits {formatMoney(draftTotals.credit)}</span>
              <span className={draftTotals.balanced ? "text-success" : "text-warning"}>
                {draftTotals.balanced ? "Balanced" : "Out of balance"}
              </span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEntryOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => createEntry.mutate()}
              disabled={!draftTotals.balanced || createEntry.isPending}
            >
              <Check className="mr-2 size-4" />
              Post voucher
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* New account */}
      <Dialog open={accountOpen} onOpenChange={setAccountOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add account</DialogTitle>
            <DialogDescription>Extend the chart of accounts for this company.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="account-code">Code</Label>
              <Input
                id="account-code"
                value={accountForm.code}
                onChange={(event) =>
                  setAccountForm((current) => ({ ...current, code: event.target.value }))
                }
                placeholder="5400"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="account-name">Name</Label>
              <Input
                id="account-name"
                value={accountForm.name}
                onChange={(event) =>
                  setAccountForm((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="Marketing"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="account-type">Type</Label>
              <Select
                value={accountForm.type}
                onValueChange={(value) =>
                  setAccountForm((current) => ({ ...current, type: value as AccountType }))
                }
              >
                <SelectTrigger id="account-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACCOUNT_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {ACCOUNT_TYPE_LABELS[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAccountOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => createAccount.mutate()} disabled={createAccount.isPending}>
              Save account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Voucher lines */}
      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Voucher {selected?.entry_number}</DialogTitle>
            <DialogDescription>{selected?.memo}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            {(selectedLinesQuery.data ?? []).map((line) => (
              <div key={line.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate">{accountName(line.account_id)}</span>
                <span className="stat-tabular shrink-0">
                  {Number(line.debit) > 0
                    ? `Dr ${formatMoney(line.debit)}`
                    : `Cr ${formatMoney(line.credit)}`}
                </span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
