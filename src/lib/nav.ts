import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, ShoppingCart, Receipt, Pill, Boxes, Layers, CalendarClock, SlidersHorizontal, PackageCheck, ClipboardList, Truck, Users,
  UserCheck, CalendarRange, Wallet, Landmark, Banknote, ReceiptText, BarChart3, Undo2, Bell, ShieldCheck, Settings, Contact, ArrowLeftRight,
} from "lucide-react";

export type NavItem = { href: string; key: string; icon: LucideIcon; perm: string | string[]; feature?: "multiBranch" | "customers" };
export type NavGroup = { key: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  { key: "overview", items: [{ href: "/dashboard", key: "dashboard", icon: LayoutDashboard, perm: "dashboard.view" }] },
  {
    key: "sales",
    items: [
      { href: "/pos", key: "pos", icon: ShoppingCart, perm: "sales.create" },
      { href: "/sales", key: "sales", icon: Receipt, perm: "sales.view" },
      { href: "/returns", key: "returns", icon: Undo2, perm: "returns.view" },
      { href: "/customers", key: "customers", icon: Contact, perm: "customers.view", feature: "customers" },
    ],
  },
  {
    key: "inventory",
    items: [
      { href: "/medicines", key: "medicines", icon: Pill, perm: "medicines.view" },
      { href: "/inventory", key: "inventory", icon: Boxes, perm: "inventory.view" },
      { href: "/batches", key: "batches", icon: Layers, perm: "batches.view" },
      { href: "/expiry", key: "expiry", icon: CalendarClock, perm: "expiry.view" },
      { href: "/stock-adjustments", key: "adjustments", icon: SlidersHorizontal, perm: "adjustments.view" },
      { href: "/transfers", key: "transfers", icon: ArrowLeftRight, perm: "transfers.view", feature: "multiBranch" },
    ],
  },
  {
    key: "purchasing",
    items: [
      { href: "/purchases", key: "purchases", icon: PackageCheck, perm: "purchases.view" },
      { href: "/purchase-orders", key: "purchase_orders", icon: ClipboardList, perm: "purchase_orders.view" },
      { href: "/suppliers", key: "suppliers", icon: Truck, perm: "suppliers.view" },
    ],
  },
  {
    key: "people",
    items: [
      { href: "/employees", key: "employees", icon: Users, perm: "employees.view" },
      { href: "/attendance", key: "attendance", icon: UserCheck, perm: "attendance.view" },
      { href: "/shifts", key: "shifts", icon: CalendarRange, perm: "shifts.view" },
      { href: "/payroll", key: "payroll", icon: Wallet, perm: "payroll.view" },
    ],
  },
  {
    key: "finance",
    items: [
      { href: "/finance", key: "finance", icon: Landmark, perm: "finance.view" },
      { href: "/cash-registers", key: "cash", icon: Banknote, perm: "cash.view" },
      { href: "/expenses", key: "expenses", icon: ReceiptText, perm: "expenses.view" },
      { href: "/reports", key: "reports", icon: BarChart3, perm: "reports.view" },
    ],
  },
  {
    key: "system",
    items: [
      { href: "/notifications", key: "notifications", icon: Bell, perm: "notifications.view" },
      { href: "/audit-logs", key: "audit", icon: ShieldCheck, perm: "audit.view" },
      { href: "/settings", key: "settings", icon: Settings, perm: ["settings.view", "users.view", "roles.view", "backups.view"] },
    ],
  },
];

/** Route → required permission, used by the server layout to block direct URL access. */
export const ROUTE_PERMS: [string, string | string[]][] = NAV.flatMap((g) => g.items.map((i) => [i.href, i.perm] as [string, string | string[]]));
