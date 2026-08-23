# SRS Compliance Audit

Status legend: **Done** = implemented and tested end to end · **Partial** = usable but a
sub-requirement is outstanding · **Open** = not implemented in this build.

## Platform

| SRS area | Status | Notes |
| -------- | ------ | ----- |
| Multi-company / multi-branch tenancy | Done | `companies`, `branches`, every table scoped by `company_id`/`branch_id`, enforced by RLS |
| Authentication (email + password) | Done | Supabase Auth; first registered user becomes OWNER, later users join the company |
| Roles & permissions | Done | 12-role enum in `user_roles`, `permissions`/`role_permissions` matrix, `has_role()` guard, UI gating via `useAuth().can()` |
| Audit trail | Done | `audit_logs` table with document/actor references |
| Settings (tax %, service charge, currency, receipt) | Done | `restaurant_settings`, consumed by the order-total trigger |

## Operations

| Module | Status | Notes |
| ------ | ------ | ----- |
| POS terminal (dine-in, takeaway, delivery) | Done | Ticket building, modifiers, discounts, send-to-kitchen, settlement; verified end to end |
| Orders & order lifecycle | Done | NEW → PREPARING → READY → SERVED → PAID, realtime updates |
| Payments & invoices | Done | Cash/card/wallet tenders, split settlement, printable receipt, settlement history |
| Kitchen Display | Done | Live tickets by station with status transitions (realtime) |
| Floor plan & tables | Done | Table states incl. automatic "needs cleaning" after settlement |
| Reservations | Done | Booking, party size, status workflow |
| Delivery | Done | Riders and assignment tracking |
| Menu & modifiers | Done | Categories, items, modifier groups, availability |
| Recipes & costing | Done | Bill of materials, live plate cost and margin from item costs |
| Production / central kitchen batches | Done | Posting consumes inputs (with loss factor) and stocks the finished good at computed cost |
| Inventory items & stock | Done | Stock on hand per branch, moving-average cost, full stock ledger |
| Purchase orders | Done | Draft → approved → received, auto totals, sequential numbering |
| Goods receiving | Done | GRN posting updates stock, cost and ledger |
| Wastage | Done | Reason-coded write-offs with stock impact |
| Expenses | Done | Categories, approval workflow, automatic journal posting |
| Accounting (chart of accounts, journals, trial balance) | Done | Double-entry with a balance guard; sales and approved expenses post automatically |
| Reports & dashboards | Done | Sales, channel mix, top items, average ticket, stock valuation, P&L |
| Users administration | Done | Invite/assign roles, branch defaults |

## Outstanding

| Module | Status | Notes |
| ------ | ------ | ----- |
| HR: employees, attendance, payroll | Open | Not implemented in this build; recommended next increment — `employees`, `attendance`, `payroll_runs` tables plus a payroll journal posting trigger reusing the existing accounting engine |
| Customer loyalty / points programme | Open | Not implemented; would attach to `orders` via a `customers` + `loyalty_transactions` pair |
| Multi-jurisdiction tax engine | Partial | Single configurable tax rate and service charge per branch; per-item/per-jurisdiction tax classes are not modelled |

Everything marked **Done** was exercised against the live database during testing —
including a full POS sale (`ORD-20260813-0002`, Rs 1,258.40) that produced the expected
payment row and a balanced sales journal entry (Cash 1,258.40 = Sales 1,040.00 +
Service charge 52.00 + Tax payable 166.40).
