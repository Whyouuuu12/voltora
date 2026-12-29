export const PERMISSIONS = {
  DASHBOARD_VIEW: "dashboard.view",
  PRODUCTS_VIEW: "products.view",
  PRODUCTS_MANAGE: "products.manage",
  CATEGORIES_MANAGE: "categories.manage",
  BRANDS_MANAGE: "brands.manage",
  INVENTORY_VIEW: "inventory.view",
  INVENTORY_MANAGE: "inventory.manage",
  ORDERS_VIEW: "orders.view",
  ORDERS_PACK: "orders.pack",
  ORDERS_SHIP: "orders.ship",
  ORDERS_MANAGE: "orders.manage",
  ORDERS_CANCEL: "orders.cancel",
  ORDERS_REFUND: "orders.refund",
  CUSTOMERS_VIEW: "customers.view",
  CUSTOMERS_MANAGE: "customers.manage",
  COUPONS_VIEW: "coupons.view",
  COUPONS_MANAGE: "coupons.manage",
  REVIEWS_MODERATE: "reviews.moderate",
  REPORTS_VIEW: "reports.view",
  SETTINGS_VIEW: "settings.view",
  SETTINGS_MANAGE: "settings.manage",
  USERS_MANAGE: "users.manage",
  AUDIT_VIEW: "audit.view",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const PERMISSION_DEFINITIONS: { key: PermissionKey; group: string; description: string }[] = [
  { key: "dashboard.view", group: "Dashboard", description: "Open the admin dashboard overview" },
  { key: "products.view", group: "Catalog", description: "View products in the admin dashboard" },
  { key: "products.manage", group: "Catalog", description: "Create, edit and archive products" },
  { key: "categories.manage", group: "Catalog", description: "Create, edit and remove categories" },
  { key: "brands.manage", group: "Catalog", description: "Create, edit and remove brands" },
  { key: "inventory.view", group: "Inventory", description: "View stock levels and movement history" },
  { key: "inventory.manage", group: "Inventory", description: "Record stock in, stock out and adjustments" },
  { key: "orders.view", group: "Orders", description: "View orders and customer order details" },
  { key: "orders.pack", group: "Orders", description: "Move paid orders to processing and packed" },
  { key: "orders.ship", group: "Orders", description: "Add tracking numbers and mark shipments delivered" },
  { key: "orders.manage", group: "Orders", description: "Full order workflow including completion" },
  { key: "orders.cancel", group: "Orders", description: "Cancel unpaid or unshipped orders" },
  { key: "orders.refund", group: "Orders", description: "Refund payments and resolve return requests" },
  { key: "customers.view", group: "Customers", description: "View customer profiles and order history" },
  { key: "customers.manage", group: "Customers", description: "Suspend or reactivate customer accounts" },
  { key: "coupons.view", group: "Promotions", description: "View discount coupons" },
  { key: "coupons.manage", group: "Promotions", description: "Create, edit and deactivate coupons" },
  { key: "reviews.moderate", group: "Reviews", description: "Approve, hide and delete product reviews" },
  { key: "reports.view", group: "Reports", description: "View and export sales, inventory and customer reports" },
  { key: "settings.view", group: "System", description: "View store configuration" },
  { key: "settings.manage", group: "System", description: "Change store, tax, payment and shipping configuration" },
  { key: "users.manage", group: "System", description: "Create staff accounts and assign roles" },
  { key: "audit.view", group: "System", description: "View the admin action audit trail" },
];

const ADMIN_PERMISSIONS: PermissionKey[] = PERMISSION_DEFINITIONS.map((p) => p.key).filter(
  (key) => key !== "settings.manage" && key !== "users.manage",
);

export const ROLE_PERMISSIONS: Record<string, PermissionKey[]> = {
  SUPER_ADMIN: PERMISSION_DEFINITIONS.map((p) => p.key),
  ADMIN: ADMIN_PERMISSIONS,
  WAREHOUSE_STAFF: [
    "dashboard.view",
    "products.view",
    "inventory.view",
    "inventory.manage",
    "orders.view",
    "orders.pack",
    "orders.ship",
    "reports.view",
  ],
  CUSTOMER_SERVICE: [
    "dashboard.view",
    "products.view",
    "orders.view",
    "orders.cancel",
    "customers.view",
    "reviews.moderate",
  ],
  CUSTOMER: [],
};

export function permissionsForRoles(roleNames: string[]): PermissionKey[] {
  const set = new Set<PermissionKey>();
  for (const role of roleNames) {
    for (const perm of ROLE_PERMISSIONS[role] ?? []) set.add(perm);
  }
  return [...set];
}

export function hasPermission(permissions: string[], permission: PermissionKey): boolean {
  return permissions.includes(permission);
}

export function hasAnyPermission(permissions: string[], required: PermissionKey[]): boolean {
  return required.some((p) => permissions.includes(p));
}
