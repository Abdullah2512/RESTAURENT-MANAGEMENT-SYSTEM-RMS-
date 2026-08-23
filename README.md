# Synexus RMS — Restaurant Management System

A multi-branch restaurant management platform: point of sale, kitchen display, menu &
recipe costing, inventory & purchasing, production, floor & delivery, expenses,
double-entry accounting, reporting, and role-based administration.

```
/
├── frontend/   React 19 + TanStack Start app (UI, routing, SSR)
├── backend/    Postgres schema, RLS policies, business-logic triggers, seed data
├── docs/       Architecture, SRS compliance audit, and the User Manual
└── README.md
```

## Tech stack

| Layer     | Technology                                                        |
| --------- | ----------------------------------------------------------------- |
| Frontend  | React 19, TanStack Start / Router, TanStack Query, Tailwind CSS 4, shadcn-style UI |
| Backend   | Postgres (Supabase) — tables, RLS, SQL functions and triggers      |
| Auth      | Supabase Auth (email + password), role table + `has_role()` guard  |
| Tooling   | Vite 8, TypeScript, ESLint, Prettier, pnpm workspaces              |

Business rules (order totals, tax, service charge, stock movements, GRN posting,
production consumption, journal posting) live in the database as triggers and
functions, so they cannot be bypassed by a client.

## Prerequisites

- Node.js 20+
- pnpm 10+ (`corepack enable && corepack prepare pnpm@10 --activate`)
- A Supabase project (hosted or local via the Supabase CLI)

## Setup

```bash
pnpm install                       # installs all workspaces
cp frontend/.env.example frontend/.env
cp backend/.env.example  backend/.env
# fill in your project URL + publishable key
pnpm dev                           # http://localhost:8080
```

### Database

All schema and demo data live in `backend/supabase/migrations`, applied in order.

```bash
cd backend
supabase link --project-ref <your-ref>
pnpm db:push        # apply all migrations to the linked project
pnpm db:types       # regenerate frontend TypeScript types
```

For a local database: `supabase start` then `pnpm db:reset` (applies every migration
including the demo dataset).

## Scripts (run from the repo root)

| Command          | Description                        |
| ---------------- | ---------------------------------- |
| `pnpm dev`       | Start the app on port 8080         |
| `pnpm build`     | Production build                   |
| `pnpm preview`   | Serve the production build         |
| `pnpm typecheck` | TypeScript check                   |
| `pnpm lint`      | ESLint                             |
| `pnpm format`    | Prettier                           |

## First login

Register the first account at `/auth`; it becomes the company **OWNER** with full
access. Demo dataset ("Spice Route Restaurant") ships with branches, suppliers,
inventory, menu, recipes, tables and a chart of accounts.

Demo credentials used during testing: `owner@spiceroute.pk` / `Spice#2026`.

## Documentation

- [User Manual](docs/USER-MANUAL.md) — every role, module and workflow
- [Architecture](docs/ARCHITECTURE.md) — data model, security model, business logic
- [SRS Compliance](docs/SRS-COMPLIANCE.md) — requirement-by-requirement status
