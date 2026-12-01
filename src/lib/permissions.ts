// Central permission catalog. Keys are "<module>.<action>".
// Enforced server-side in every API route (see src/server/http.ts) and mirrored in the UI.

export const PERMISSION_CATALOG: Record<string, string[]> = {
  dashboard: ["view"],
  sales: ["view", "view_all", "create", "void", "discount", "discount_override", "print", "export", "hold"],
  returns: ["view", "create", "approve", "export"],
  medicines: ["view", "create", "edit", "delete", "price", "import", "export", "print"],
  inventory: ["view", "view_cost", "export", "manage"],
  batches: ["view", "edit", "manage"],
  expiry: ["view", "manage", "export"],
  adjustments: ["view", "create", "approve", "export"],
  transfers: ["view", "create", "approve", "manage"],
  purchase_orders: ["view", "create", "edit", "approve", "export", "print"],
  purchases: ["view", "create", "approve", "export"],
  suppliers: ["view", "create", "edit", "delete", "pay", "export"],
  customers: ["view", "create", "edit", "export"],
  employees: ["view", "create", "edit", "delete", "salary_view", "notes", "export"],
  attendance: ["view", "create", "edit", "approve", "manage", "export"],
  shifts: ["view", "create", "edit", "approve", "manage"],
  payroll: ["view", "create", "edit", "approve", "pay", "export", "print"],
  finance: ["view", "adjust", "export"],
  cash: ["view", "create", "withdraw", "approve", "manage"],
  expenses: ["view", "create", "edit", "approve", "pay", "export"],
  reports: ["view", "financial", "employee", "export", "print"],
  notifications: ["view", "manage"],
  audit: ["view", "export"],
  users: ["view", "create", "edit", "manage"],
  roles: ["view", "manage"],
  settings: ["view", "manage"],
  backups: ["view", "create"],
};

export const ALL_PERMISSIONS: string[] = Object.entries(PERMISSION_CATALOG).flatMap(([m, actions]) =>
  actions.map((a) => `${m}.${a}`),
);

const all = ALL_PERMISSIONS;
const pick = (...mods: string[]) => all.filter((p) => mods.includes(p.split(".")[0]));
const only = (...keys: string[]) => keys;

export const DEFAULT_ROLES: {
  key: string;
  name: string;
  nameAr: string;
  maxDiscountPercent: number;
  permissions: string[];
}[] = [
  { key: "owner", name: "Owner", nameAr: "المالك", maxDiscountPercent: 100, permissions: all },
  {
    key: "admin",
    name: "Administrator",
    nameAr: "مدير النظام",
    maxDiscountPercent: 50,
    permissions: all,
  },
  {
    key: "manager",
    name: "Pharmacy Manager",
    nameAr: "مدير الصيدلية",
    maxDiscountPercent: 20,
    permissions: [
      ...pick("dashboard", "sales", "returns", "medicines", "inventory", "batches", "expiry", "adjustments",
        "transfers", "purchase_orders", "purchases", "suppliers", "customers", "attendance", "shifts", "cash",
        "expenses", "notifications"),
      ...only("employees.view", "employees.create", "employees.edit", "employees.export", "reports.view",
        "reports.employee", "reports.export", "reports.print", "finance.view", "payroll.view", "audit.view",
        "users.view", "settings.view"),
    ],
  },
  {
    key: "pharmacist",
    name: "Pharmacist",
    nameAr: "صيدلي",
    maxDiscountPercent: 10,
    permissions: only("dashboard.view", "sales.view", "sales.create", "sales.discount", "sales.print", "sales.hold",
      "returns.view", "returns.create", "medicines.view", "medicines.print", "inventory.view", "batches.view",
      "expiry.view", "adjustments.view", "adjustments.create", "customers.view", "customers.create",
      "cash.view", "cash.create", "notifications.view", "shifts.view", "attendance.view"),
  },
  {
    key: "cashier",
    name: "Cashier",
    nameAr: "كاشير",
    maxDiscountPercent: 5,
    permissions: only("sales.view", "sales.create", "sales.discount", "sales.print", "sales.hold", "returns.view",
      "returns.create", "medicines.view", "customers.view", "customers.create", "cash.view", "cash.create",
      "notifications.view", "shifts.view"),
  },
  {
    key: "inventory_manager",
    name: "Inventory Manager",
    nameAr: "مدير المخزون",
    maxDiscountPercent: 0,
    permissions: [
      ...pick("medicines", "inventory", "batches", "expiry", "adjustments", "transfers", "purchase_orders",
        "purchases", "suppliers"),
      ...only("dashboard.view", "reports.view", "reports.export", "reports.print", "notifications.view"),
    ].filter((p) => p !== "suppliers.pay"),
  },
  {
    key: "accountant",
    name: "Accountant",
    nameAr: "محاسب",
    maxDiscountPercent: 0,
    permissions: [
      ...pick("finance", "expenses", "payroll", "reports"),
      ...only("dashboard.view", "sales.view", "sales.view_all", "sales.export", "returns.view", "suppliers.view",
        "suppliers.pay", "suppliers.export", "purchases.view", "purchase_orders.view", "cash.view", "cash.approve",
        "employees.view", "employees.salary_view", "inventory.view", "inventory.view_cost", "notifications.view",
        "audit.view"),
    ],
  },
];

export function hasPerm(perms: Set<string> | string[], key: string | string[]): boolean {
  const s = perms instanceof Set ? perms : new Set(perms);
  const keys = Array.isArray(key) ? key : [key];
  return keys.some((k) => s.has(k));
}
