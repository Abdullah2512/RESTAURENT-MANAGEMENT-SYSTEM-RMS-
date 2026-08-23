# Synexus RMS — User Manual

A complete, plain-language guide to running your restaurant on Synexus RMS.

---

## 1. System overview

Synexus RMS runs your whole restaurant from one place:

- **Front of house** — POS terminal, floor plan, reservations, delivery
- **Kitchen** — live kitchen display and production batches
- **Menu** — menu items, modifiers, recipes and plate costing
- **Back of house** — inventory, suppliers, purchase orders, goods receiving, wastage
- **Finance** — expenses, general ledger, trial balance, reports
- **Administration** — users, roles and permissions, settings

Everything is connected. A sale reduces nothing on its own — but it prices itself from
the menu, applies your tax and service charge, produces an invoice and posts an
accounting entry automatically. A goods receipt raises stock and cost. A production
batch consumes ingredients. You never re-key the same figure twice.

**Layout of the screen**

- Left: the sidebar, grouped into Overview, Point of Sale, Kitchen, Menu & Recipes,
  Inventory & Purchase, Floor & Delivery, Finance, Administration.
- Top: branch name, your account menu, sign-out.
- Middle: the module you selected. Most modules have a search box, filters, and a
  primary blue action button at the top right.

You only see the modules your role allows.

---

## 2. Logging in

1. Open the app URL (locally: `http://localhost:8080`).
2. Click **Sign in** and enter your email and password.
3. First time on a brand-new database? Use **Create account** — the very first account
   becomes the **Owner** of the company and gets full access. Everyone who registers
   afterwards joins the same company and must be given a role by an Owner or Admin.

Demo login for the sample dataset: `owner@spiceroute.pk` / `Spice#2026`.

**Forgot your password?** Ask an Owner/Admin to reset it from **Users**.

**Signing out** — account menu (top right) → *Sign out*. Always sign out on a shared
POS terminal at the end of a shift.

---

## 3. Roles — who can do what

| Role | Typical person | Main access |
| ---- | -------------- | ----------- |
| **Owner** | Proprietor | Everything, including deleting data and managing Admins |
| **Admin** | General manager | Everything except owner-level destructive actions |
| **Manager** | Branch manager | All operations, approvals, reports; no permission editing |
| **Cashier** | Till operator | POS, orders, payments, own shift reports |
| **Waiter** | Floor staff | POS ticket entry, floor plan, reservations |
| **Chef** | Kitchen lead | Kitchen display, production, recipes (read), wastage |
| **Inventory Manager** | Storekeeper | Items, stock, wastage, goods receiving |
| **Purchase Officer** | Buyer | Suppliers, purchase orders, goods receiving |
| **Accountant** | Finance | Expenses, ledger, reports, payments |
| **HR Manager** | People ops | User records (HR module is a planned addition) |
| **Delivery Rider** | Rider | Delivery assignments |
| **Auditor** | External reviewer | Read-only across the system |

Roles are checked by the database, not just hidden in the interface — a user cannot
reach data their role forbids even outside the app.

---

## 4. Daily workflows

### 4.1 Opening the day

1. **Dashboard** — check yesterday's sales, open orders and low-stock alerts.
2. **Floor Plan** — clear any tables left in *Needs cleaning*.
3. **Menu** — switch out-of-stock dishes to *Unavailable* so the POS hides them.

### 4.2 Taking an order (POS Terminal)

1. Go to **POS Terminal**.
2. Choose the order type: **Dine-in** (pick a table), **Takeaway** or **Delivery**.
3. Tap menu categories, then dishes, to add them to the ticket. Tap a line to change
   quantity, add modifiers (e.g. *extra spicy*, *no onions*) or add a kitchen note.
4. Apply a discount if allowed — enter an amount or percentage; the totals recalculate.
5. The ticket panel always shows Subtotal, Discount, Tax, Service charge and Total.
6. Press **Send to kitchen**. The ticket appears instantly on the Kitchen Display and
   the order number is issued (e.g. `ORD-20260813-0002`).
7. You can keep adding courses to the same ticket; each addition re-sends to kitchen.

### 4.3 Settling a bill

1. In **POS Terminal** (or **Orders**), open the ticket and press **Settle payment**.
2. Choose the tender: Cash, Card, Wallet, Bank transfer. For cash, enter the amount
   given and the app shows the change.
3. Split payments: record the first tender, then add another until the balance is zero.
4. The order is marked **Paid**, the invoice is available in **Payments**, the table is
   flagged for cleaning, and the sales journal entry is posted automatically.
5. Press **Print receipt** for a printable invoice.

### 4.4 Kitchen (Kitchen Display)

Tickets arrive automatically — no refresh needed.

- **Start** moves an item to *Preparing*.
- **Ready** marks it done; the waiter sees it on the floor.
- **Served** closes the item.
  The order's status follows its items, so a ticket only shows *Ready* when all
  its items are ready.

### 4.5 Floor and reservations

- **Floor Plan** — see every table's state: Free, Occupied, Reserved, Needs cleaning.
  Tap a table to open its ticket or mark it clean.
- **Reservations** — add a booking with guest name, phone, party size, date, time and
  table. Update the status to Seated, Completed or No-show as the evening progresses.

### 4.6 Delivery

- **Delivery** — riders are listed with their availability. Assign an order to a rider,
  then track it from Assigned → Picked up → Delivered.

### 4.7 Purchasing and receiving

1. **Suppliers** — create the supplier once (name, contact, payment terms).
2. **Purchase Orders** → *New PO*: pick supplier and branch, add items with quantity and
   unit price. The total is calculated for you. Save as **Draft**, then **Approve**.
3. When the delivery arrives, go to **Goods Receiving** → *New GRN*, select the PO, and
   enter the quantities actually received (they may differ from what was ordered).
4. **Post** the GRN. Stock increases, the item's average cost updates, and a stock
   ledger entry records exactly what happened.

### 4.8 Stock control

- **Items** — the master list of everything you buy or produce: unit, category,
  reorder level, cost.
- **Stock** — current quantity per branch, valuation, and items below reorder level.
- **Wastage** — record spoilage, breakage or staff meals with a reason. Stock reduces
  and the cost is visible in reports.

### 4.9 Recipes, costing and production

- **Recipes** — define what a dish is made of. Each line is an inventory item with a
  quantity and an optional loss factor.
- **Costing** — shows plate cost, selling price, margin and food-cost percentage for
  every dish, recalculated whenever purchase prices change.
- **Production** — for central-kitchen or prep items (sauces, doughs, bulk biryani):
  create a batch, enter the output quantity, and **Post** it. Ingredients are consumed
  from stock and the finished item is added at its calculated cost.

### 4.10 Expenses

1. **Expenses** → *New expense*: category (rent, utilities, salaries, repairs…),
   amount, date, payment method, optional note.
2. A manager approves it. On approval the expense is posted to the ledger
   automatically.

---

## 5. Dashboards and reports

**Dashboard** — today at a glance: sales, orders, average ticket, open tickets,
low-stock warnings.

**Reports** — choose a date range and read:

- *Gross sales, discounts, net sales, tax collected, service charge*
- *Sales by channel* (dine-in / takeaway / delivery)
- *Top selling items* by quantity and revenue
- *Average ticket value*
- *Stock valuation* at current average cost
- *Profit & loss summary* — revenue, cost of goods sold, expenses, net profit

**Payments** — every settlement with tender type, plus a searchable invoice archive and
reprintable receipts.

**Ledger** — accountants get the *General Ledger* (every posted line by account), the
*Trial Balance* (must always balance), and *Manual Voucher* entry for adjustments such
as depreciation or owner drawings. A voucher will not post unless debits equal credits.

---

## 6. Settings and administration

- **Settings** — company and branch details, currency, tax percentage, service charge
  percentage, receipt footer. Changing the tax rate affects new orders only.
- **Users** — add staff, set their default branch, assign roles, deactivate leavers.
- **Roles & Permissions** — review which permissions each role holds.

Only Owners and Admins can change roles or permissions.

---

## 7. Common tasks — quick reference

| I want to… | Go to |
| ---------- | ----- |
| Take an order | POS Terminal |
| Split a bill | POS Terminal → Settle payment → add tenders |
| Reprint a receipt | Payments → find invoice → Print |
| Void/adjust a line before payment | POS Terminal → tap the line |
| Mark a dish sold out | Menu → item → Unavailable |
| Add a new dish | Menu → New item, then Recipes to cost it |
| Order stock | Purchase Orders → New PO |
| Receive stock | Goods Receiving → New GRN → Post |
| Write off spoilage | Wastage → New entry |
| Check what's running low | Stock → Below reorder level |
| See profit for last month | Reports → set date range |
| Record rent | Expenses → New expense → approve |
| Add a staff account | Users → Invite, then assign a role |

---

## 8. Troubleshooting

| Symptom | What to do |
| ------- | ---------- |
| "You do not have permission" | Your role lacks that action — ask an Owner/Admin to adjust it in Roles & Permissions |
| Signed out unexpectedly | The session expired; sign in again. Unsaved ticket lines already sent to kitchen are safe |
| Kitchen screen not updating | Check the internet connection, then refresh once; tickets are re-loaded from the server |
| Table stuck on "Needs cleaning" | Floor Plan → tap the table → Mark clean |
| Totals look wrong | Settings → check tax and service-charge percentages; existing orders keep the rate they were created with |
| Stock quantity looks wrong | Stock → open the item's ledger to see every movement (receipt, sale, wastage, production) |
| Trial balance does not balance | Not possible for automatic entries; check recent manual vouchers in Ledger |
| Nothing loads after login | Confirm the database keys in `frontend/.env` are correct and the project is online |

---

## 9. Demo / seed data

The migrations create a ready-to-demo company, **Spice Route Restaurant**:

- Two branches with dining tables
- Suppliers, inventory items with units and categories, opening stock
- A full menu (e.g. Chicken Biryani, Garlic Naan) with modifier groups
- Recipes for costing
- Expense categories and a restaurant chart of accounts

Sign in with `owner@spiceroute.pk` / `Spice#2026`, or register your own first user on a
clean database to become the Owner.

---

## 10. Local setup with pnpm

```bash
# 1. Install dependencies for both workspaces
pnpm install

# 2. Configure environment
cp frontend/.env.example frontend/.env
cp backend/.env.example  backend/.env
#    fill in VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY

# 3. Apply the database (hosted project)
cd backend && supabase link --project-ref <your-ref> && pnpm db:push && cd ..
#    …or locally: cd backend && supabase start && pnpm db:reset

# 4. Run
pnpm dev            # http://localhost:8080
```

Other commands: `pnpm build`, `pnpm preview`, `pnpm typecheck`, `pnpm lint`,
`pnpm format`.

Open the folder in VS Code and everything works out of the box — the repository is a
plain pnpm workspace with `frontend/` and `backend/` packages.
