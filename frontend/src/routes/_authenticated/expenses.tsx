import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileText, Plus, ShieldOff, X } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatDate, formatMoney, type Supplier } from "@/lib/inventory";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/pos";
import {
  EXPENSE_STATUS_LABELS,
  opsTone,
  type Expense,
  type ExpenseCategory,
} from "@/lib/operations";
import { cn } from "@/lib/utils";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

const METHODS: PaymentMethod[] = ["CASH", "CARD", "BANK_TRANSFER", "WALLET", "CREDIT"];

export const Route = createFileRoute("/_authenticated/expenses")({
  head: () => ({
    meta: [
      { title: "Expenses — Synexus RMS" },
      {
        name: "description",
        content:
          "Capture restaurant expenses by category and supplier, then approve or reject them with a full audit trail.",
      },
      { property: "og:title", content: "Expenses — Synexus RMS" },
      {
        property: "og:description",
        content: "Category-based expense capture with approval workflow.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ExpensesPage,
});

function ExpensesPage() {
  const { can, isAdmin, company, profile, branches, user } = useAuth();
  const queryClient = useQueryClient();

  const canView = isAdmin || can("expense.view");
  const canCreate = isAdmin || can("expense.create");
  const canApprove = isAdmin || can("expense.approve");
  const branchId = profile?.default_branch_id ?? branches[0]?.id ?? null;

  const categoriesQuery = useQuery({
    queryKey: ["expense-categories"],
    queryFn: async (): Promise<ExpenseCategory[]> => {
      const { data, error } = await supabase.from("expense_categories").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const suppliersQuery = useQuery({
    queryKey: ["suppliers", "expenses"],
    queryFn: async (): Promise<Supplier[]> => {
      const { data, error } = await supabase.from("suppliers").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const expensesQuery = useQuery({
    queryKey: ["expenses"],
    queryFn: async (): Promise<Expense[]> => {
      const { data, error } = await supabase
        .from("expenses")
        .select("*")
        .order("expense_date", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const createCategory = useMutation({
    mutationFn: async (input: { name: string; description: string }) => {
      if (!company?.id) throw new Error("No company context");
      const { error } = await supabase.from("expense_categories").insert({
        company_id: company.id,
        name: input.name,
        description: input.description || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Category added");
      void queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const createExpense = useMutation({
    mutationFn: async (input: {
      category_id: string | null;
      supplier_id: string | null;
      expense_date: string;
      amount: number;
      method: PaymentMethod;
      reference: string;
      description: string;
    }) => {
      if (!company?.id) throw new Error("No company context");
      if (!branchId) throw new Error("No branch assigned to your profile");
      const { error } = await supabase.from("expenses").insert({
        company_id: company.id,
        branch_id: branchId,
        category_id: input.category_id,
        supplier_id: input.supplier_id,
        expense_date: input.expense_date,
        amount: input.amount,
        method: input.method,
        reference: input.reference || null,
        description: input.description,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Expense submitted for approval");
      void queryClient.invalidateQueries({ queryKey: ["expenses"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const decide = useMutation({
    mutationFn: async (input: { id: string; approve: boolean }) => {
      const { error } = await supabase
        .from("expenses")
        .update({ status: input.approve ? "APPROVED" : "REJECTED" })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: (_data, variables) => {
      toast.success(variables.approve ? "Expense approved" : "Expense rejected");
      void queryClient.invalidateQueries({ queryKey: ["expenses"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view expenses"
        body="Your roles don't include the expense.view permission."
      />
    );
  }

  const categories = categoriesQuery.data ?? [];
  const suppliers = suppliersQuery.data ?? [];
  const expenses = expensesQuery.data ?? [];
  const categoryName = (id: string | null) =>
    id ? (categories.find((entry) => entry.id === id)?.name ?? "Category") : "Uncategorised";
  const supplierName = (id: string | null) =>
    id ? (suppliers.find((entry) => entry.id === id)?.name ?? "Supplier") : "—";

  const approvedTotal = expenses
    .filter((expense) => expense.status === "APPROVED")
    .reduce((sum, expense) => sum + Number(expense.amount), 0);
  const pendingTotal = expenses
    .filter((expense) => expense.status === "PENDING")
    .reduce((sum, expense) => sum + Number(expense.amount), 0);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        icon={FileText}
        title="Expenses"
        subtitle="Every expense waits for approval, so operating cost only counts once a manager signs off."
        action={
          canCreate ? (
            <ExpenseDialog
              categories={categories.filter((category) => category.is_active)}
              suppliers={suppliers.filter((supplier) => supplier.is_active)}
              pending={createExpense.isPending}
              onSubmit={(payload) => createExpense.mutate(payload)}
            />
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="surface-card p-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Approved total</p>
          <p className="stat-tabular mt-1 text-2xl font-bold">{formatMoney(approvedTotal)}</p>
        </div>
        <div className="surface-card p-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Awaiting approval</p>
          <p className="stat-tabular mt-1 text-2xl font-bold">{formatMoney(pendingTotal)}</p>
        </div>
      </div>

      <Tabs defaultValue="expenses">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="expenses">Expenses</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
        </TabsList>

        <TabsContent value="expenses" className="mt-4">
          {expensesQuery.isLoading ? (
            <Skeleton className="h-52 w-full" />
          ) : expenses.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No expenses recorded"
              body="Log rent, utilities, salaries and other running costs to see true profitability."
            />
          ) : (
            <div className="surface-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Description</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Supplier</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 text-right font-semibold">Amount</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((expense) => (
                    <tr key={expense.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3 font-medium">
                        {expense.description}
                        <span className="block text-xs text-muted-foreground">
                          {PAYMENT_METHOD_LABELS[expense.method]}
                          {expense.reference ? ` · ${expense.reference}` : ""}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {categoryName(expense.category_id)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {supplierName(expense.supplier_id)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {formatDate(expense.expense_date)}
                      </td>
                      <td className="stat-tabular px-4 py-3 text-right">
                        {formatMoney(expense.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                            opsTone(expense.status),
                          )}
                        >
                          {EXPENSE_STATUS_LABELS[expense.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canApprove && expense.status === "PENDING" && (
                          <span className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={decide.isPending}
                              onClick={() => decide.mutate({ id: expense.id, approve: true })}
                            >
                              <Check className="size-4" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={decide.isPending}
                              onClick={() => decide.mutate({ id: expense.id, approve: false })}
                            >
                              <X className="size-4" />
                              Reject
                            </Button>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="categories" className="mt-4 space-y-4">
          {canCreate && (
            <CategoryDialog
              pending={createCategory.isPending}
              onSubmit={(payload) => createCategory.mutate(payload)}
            />
          )}
          {categoriesQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : categories.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No expense categories"
              body="Add categories such as Rent, Utilities, Salaries or Maintenance."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {categories.map((category) => (
                <div key={category.id} className="surface-card p-4">
                  <p className="font-semibold">{category.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {category.description ?? "No description"}
                  </p>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ExpenseDialog({
  categories,
  suppliers,
  pending,
  onSubmit,
}: {
  categories: ExpenseCategory[];
  suppliers: Supplier[];
  pending: boolean;
  onSubmit: (payload: {
    category_id: string | null;
    supplier_id: string | null;
    expense_date: string;
    amount: number;
    method: PaymentMethod;
    reference: string;
    description: string;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState("none");
  const [supplierId, setSupplierId] = useState("none");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [reference, setReference] = useState("");
  const [description, setDescription] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          Record expense
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record expense</DialogTitle>
          <DialogDescription>
            Submitted expenses stay pending until a manager approves them.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!description.trim()) {
              toast.error("Description is required");
              return;
            }
            const value = Number(amount);
            if (!value || value <= 0) {
              toast.error("Amount must be greater than zero");
              return;
            }
            onSubmit({
              category_id: categoryId === "none" ? null : categoryId,
              supplier_id: supplierId === "none" ? null : supplierId,
              expense_date: date,
              amount: value,
              method,
              reference: reference.trim(),
              description: description.trim(),
            });
            setOpen(false);
            setAmount("");
            setReference("");
            setDescription("");
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="expense-desc">Description</Label>
            <Textarea
              id="expense-desc"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="expense-amount">Amount</Label>
              <Input
                id="expense-amount"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="expense-date">Date</Label>
              <Input
                id="expense-date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="expense-category">Category</Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger id="expense-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Uncategorised</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="expense-supplier">Supplier</Label>
            <Select value={supplierId} onValueChange={setSupplierId}>
              <SelectTrigger id="expense-supplier">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not supplier related</SelectItem>
                {suppliers.map((supplier) => (
                  <SelectItem key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="expense-method">Paid by</Label>
            <Select value={method} onValueChange={(value) => setMethod(value as PaymentMethod)}>
              <SelectTrigger id="expense-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {METHODS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {PAYMENT_METHOD_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="expense-ref">Reference</Label>
            <Input
              id="expense-ref"
              value={reference}
              placeholder="Invoice or receipt number"
              onChange={(event) => setReference(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              Submit expense
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CategoryDialog({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (payload: { name: string; description: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Plus className="size-4" />
          Add category
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add expense category</DialogTitle>
          <DialogDescription>Categories group your operating costs for reporting.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) {
              toast.error("Name is required");
              return;
            }
            onSubmit({ name: name.trim(), description: description.trim() });
            setOpen(false);
            setName("");
            setDescription("");
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="cat-name">Name</Label>
            <Input id="cat-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cat-desc">Description</Label>
            <Input
              id="cat-desc"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              Add category
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
