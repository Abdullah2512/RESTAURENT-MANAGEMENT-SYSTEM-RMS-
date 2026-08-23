# Architecture

## Overview

Synexus RMS is a single-page, server-rendered React application talking directly to a
Postgres database through the Supabase Data API. Every write is validated by Postgres
itself: row-level security decides *who* may touch a row, and triggers decide *what
happens next* (totals, stock, accounting).

```
Browser ── TanStack Router / Query ── Supabase JS client
                                          │  (JWT of the signed-in user)
                                          ▼
                         Postgres: RLS policies → triggers → tables
```

## Workspaces

### `frontend/`

```
src/
├── routes/                    file-based routes
│   ├── __root.tsx             document shell, providers, toaster
│   ├── index.tsx              public landing page
│   ├── auth.tsx               sign in / sign up
│   └── _authenticated/        every protected module (guarded layout)
├── components/                UI components (ui/ = shadcn primitives, app shell)
├── lib/                       auth context, navigation map, formatting, accounting helpers
├── integrations/supabase/     generated client + database types
└── styles.css                 design tokens and Tailwind theme
```

Routing rules: `_authenticated/route.tsx` redirects unauthenticated visitors to
`/auth`; each module route is a leaf under that layout and defines its own `head()`
metadata.

### `backend/`

```
supabase/
├── migrations/    ordered SQL: schema → RLS → functions/triggers → seed data
└── config.toml    Supabase CLI project configuration
```

## Data model (41 tables)

| Domain              | Tables |
| ------------------- | ------ |
| Tenancy & identity  | `companies`, `branches`, `profiles`, `user_roles`, `permissions`, `role_permissions`, `audit_logs` |
| Settings            | `restaurant_settings` (tax %, service charge %, currency, receipt footer) |
| Inventory           | `units`, `item_categories`, `inventory_items`, `stock_on_hand`, `stock_ledger`, `wastage_entries` |
| Purchasing          | `suppliers`, `supplier_items`, `purchase_orders`, `purchase_order_lines`, `goods_receipts`, `goods_receipt_lines` |
| Menu & recipes      | `menu_categories`, `menu_items`, `modifier_groups`, `modifiers`, `menu_item_modifier_groups`, `recipes`, `recipe_lines` |
| Sales               | `dining_tables`, `orders`, `order_items`, `order_item_modifiers`, `payments` |
| Kitchen production  | `production_batches` |
| Floor & delivery    | `reservations`, `delivery_riders`, `delivery_assignments` |
| Finance             | `expense_categories`, `expenses`, `chart_of_accounts`, `journal_entries`, `journal_entry_lines` |

Every operational table carries `company_id` and (where relevant) `branch_id`, which is
what the tenancy policies filter on.

## Security model

- **Roles** are stored in `user_roles` (never on the profile), typed by the
  `app_role` enum: OWNER, ADMIN, MANAGER, CASHIER, WAITER, CHEF, INVENTORY_MANAGER,
  PURCHASE_OFFICER, ACCOUNTANT, HR_MANAGER, DELIVERY_RIDER, AUDITOR.
- **`has_role(uid, role)`**, `is_admin()` and `current_company_id()` are
  `SECURITY DEFINER` functions with a fixed `search_path`, used inside policies to
  avoid recursive RLS.
- **RLS is enabled on every public table**, with explicit `GRANT`s to `authenticated`
  (and `service_role`); anonymous access is not granted.
- Internal primitives (`apply_stock_movement`, `recalc_order_totals`,
  `next_document_number`, `handle_new_user`) have `EXECUTE` revoked from clients, so
  they can only run from triggers.
- The UI mirrors these rules through `useAuth().can(permission)` — a convenience, not
  the security boundary.

## Business logic in the database

| Event | Trigger effect |
| ----- | -------------- |
| Order item insert/update/delete | Recalculates subtotal, discount, tax and service charge on the order using `restaurant_settings` |
| Order item status change | Rolls kitchen status up to the order (NEW → PREPARING → READY → SERVED) |
| Payment insert | Marks the order PAID when fully settled, frees/flags the table for cleaning, and posts a balanced sales journal entry |
| Goods receipt posted | Adds stock at received cost, writes stock-ledger rows and updates moving-average cost |
| Wastage entry | Removes stock and writes a negative ledger row |
| Production batch posted | Consumes recipe inputs (with loss factor) and adds the finished good at computed cost |
| Expense approved | Posts a balanced expense journal entry |
| Journal entry posted | Guard rejects the entry unless debits equal credits |
| Order / PO / GRN insert | Assigns the next sequential document number (`ORD-YYYYMMDD-####`, etc.) |

## Reporting

`/reports` derives gross and net sales, average ticket, sales by channel, top items,
stock valuation and a profit-and-loss summary from live transactions.
`/ledger` presents the general ledger, trial balance and manual voucher entry over the
same journal data, so operational reports and accounting always reconcile.
