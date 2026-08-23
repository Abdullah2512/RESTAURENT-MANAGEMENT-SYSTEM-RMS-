import {
  BadgeDollarSign,
  Boxes,
  ChefHat,
  ClipboardList,
  CreditCard,
  FileBarChart,
  FileText,
  LayoutDashboard,
  ListOrdered,
  Package,
  Receipt,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Soup,
  Store,
  Table2,
  Trash2,
  Truck,
  UtensilsCrossed,
  Users,
  Wallet,
  Warehouse,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/**
 * Sidebar model for the whole SRS module map.
 *
 * `to` items are live routes. `module` items resolve to the shared
 * /modules/$module screen, which states plainly that the module is
 * scheduled rather than pretending to hold data.
 */
export interface NavItem {
  title: string;
  icon: LucideIcon;
  permission: string;
  to?: string;
  module?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      {
        title: "Dashboard",
        icon: LayoutDashboard,
        permission: "dashboard.view",
        to: "/dashboard",
      },
      { title: "Reports", icon: FileBarChart, permission: "report.view", to: "/reports" },
    ],
  },
  {
    label: "Point of Sale",
    items: [
      { title: "POS Terminal", icon: CreditCard, permission: "order.view", to: "/pos" },
      { title: "Orders", icon: ListOrdered, permission: "order.view", to: "/orders" },
      { title: "Payments", icon: Wallet, permission: "pos_invoice.view", to: "/payments" },
          ],
  },
  {
    label: "Kitchen",
    items: [
      { title: "Kitchen Display", icon: ChefHat, permission: "kitchen_ticket.view", to: "/kitchen" },
      { title: "Production", icon: Soup, permission: "production_batch.view", to: "/production" },
    ],
  },
  {
    label: "Menu & Recipes",
    items: [
      { title: "Menu", icon: UtensilsCrossed, permission: "menu_item.view", to: "/menu" },
      { title: "Recipes", icon: ScrollText, permission: "recipe.view", to: "/recipes" },
      { title: "Costing", icon: BadgeDollarSign, permission: "costing.view", to: "/recipes" },

    ],
  },
  {
    label: "Inventory & Purchase",
    items: [
      { title: "Items", icon: Package, permission: "inventory_item.view", to: "/inventory-items" },
      { title: "Stock", icon: Warehouse, permission: "stock_on_hand.view", to: "/stock" },
      { title: "Suppliers", icon: Store, permission: "supplier.view", to: "/suppliers" },
      { title: "Purchase Orders", icon: ShoppingCart, permission: "purchase_order.view", to: "/purchase-orders" },
      { title: "Goods Receiving", icon: Boxes, permission: "grn.view", to: "/goods-receipts" },
      { title: "Wastage", icon: Trash2, permission: "wastage.view", to: "/wastage" },
    ],
  },
  {
    label: "Floor & Delivery",
    items: [
      { title: "Floor Plan", icon: Table2, permission: "table.view", to: "/tables" },
      { title: "Reservations", icon: ClipboardList, permission: "reservation.view", to: "/reservations" },
      { title: "Delivery", icon: Truck, permission: "delivery_order.view", to: "/delivery" },
    ],
  },
  {
    label: "Finance",
    items: [
      { title: "Expenses", icon: FileText, permission: "expense.view", to: "/expenses" },
      { title: "Finance & Ledger", icon: ScrollText, permission: "journal_entry.view", to: "/ledger" },
    ],
  },
  {
    label: "Administration",
    items: [
      { title: "Users", icon: Users, permission: "user.view", to: "/users" },
      { title: "Roles & Permissions", icon: ShieldCheck, permission: "role.view", to: "/roles" },
      { title: "Settings", icon: Settings, permission: "settings.view", to: "/settings" },
    ],
  },
];

export function navItemPath(item: NavItem): string {
  return item.to ?? `/modules/${item.module}`;
}

/** Human copy for the shared placeholder screen. */
export const MODULE_DETAILS: Record<string, { title: string; blurb: string; phase: string }> = {
  reports: {
    title: "Reporting & Analytics",
    blurb:
      "Sales, inventory valuation, menu profitability, purchase, payroll and P&L reports built on posted transactions.",
    phase: "Phase 5",
  },
  "pos-terminal": {
    title: "POS Terminal",
    blurb:
      "Table selection, category browsing, variants, modifiers, discounts, taxes and split payments with PDF invoicing.",
    phase: "Phase 3",
  },
  orders: {
    title: "Order Management",
    blurb: "Dine-in, takeaway and delivery orders with kitchen routing and status history.",
    phase: "Phase 3",
  },
  payments: {
    title: "Payments",
    blurb: "Cash, card and bank transfer settlement against invoices, with refunds and cash sessions.",
    phase: "Phase 3",
  },
  invoices: {
    title: "Invoice History",
    blurb: "Searchable invoice archive with printable receipts and PDF re-issue.",
    phase: "Phase 3",
  },
  "kitchen-display": {
    title: "Kitchen Display System",
    blurb: "Realtime ticket board across New, Accepted, Preparing, Ready and Completed with prep timers.",
    phase: "Phase 3",
  },
  production: {
    title: "Production Batches",
    blurb: "Semi-finished production posting that consumes ingredients and yields sub-recipes.",
    phase: "Phase 4",
  },
  "menu-categories": {
    title: "Menu Categories",
    blurb: "Channel-aware category tree driving POS layout and availability.",
    phase: "Phase 2",
  },
  "menu-items": {
    title: "Products & Variants",
    blurb: "Menu items with variants, modifier groups, combo meals and channel-wise pricing.",
    phase: "Phase 2",
  },
  recipes: {
    title: "Recipes & BOM",
    blurb: "Ingredient bills of material with yields, loss percentages and approval workflow.",
    phase: "Phase 2",
  },
  costing: {
    title: "Product Costing",
    blurb: "Raw material, packaging, wastage, labour and overhead cost roll-up with margin analysis.",
    phase: "Phase 2",
  },
  "inventory-items": {
    title: "Inventory Items",
    blurb: "Raw materials and semi-finished goods with units, reorder levels and categories.",
    phase: "Phase 2",
  },
  stock: {
    title: "Stock & Ledger",
    blurb: "Stock on hand, batch and expiry tracking, adjustments and the full movement ledger.",
    phase: "Phase 2",
  },
  suppliers: {
    title: "Suppliers",
    blurb: "Supplier master with item mapping, purchase terms, ledger and payment history.",
    phase: "Phase 2",
  },
  "purchase-orders": {
    title: "Purchase Orders",
    blurb: "Requisition to approved purchase order flow with approval rules.",
    phase: "Phase 2",
  },
  grn: {
    title: "Goods Receiving",
    blurb: "Quality check, accept or reject, batch and expiry capture, and stock posting.",
    phase: "Phase 2",
  },
  wastage: {
    title: "Wastage",
    blurb: "Wastage capture with reason codes, approval and stock write-off posting.",
    phase: "Phase 2",
  },
  "floor-plan": {
    title: "Floor & Tables",
    blurb: "Floors, table layout, live table status, merge and transfer.",
    phase: "Phase 3",
  },
  reservations: {
    title: "Reservations",
    blurb: "Table booking with covers, timing and no-show tracking.",
    phase: "Phase 3",
  },
  delivery: {
    title: "Delivery",
    blurb: "Zones, riders, dispatch, assignment and delivery status tracking.",
    phase: "Phase 4",
  },
  expenses: {
    title: "Expenses",
    blurb: "Expense capture by category with approval and journal posting.",
    phase: "Phase 4",
  },
};
