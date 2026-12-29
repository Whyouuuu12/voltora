export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PAID",
  "PROCESSING",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
  "COMPLETED",
  "CANCELLED",
  "REFUNDED",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Pending payment",
  PAID: "Paid",
  PROCESSING: "Processing",
  PACKED: "Packed",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  REFUNDED: "Refunded",
};

export const PAYMENT_STATUSES = [
  "PENDING",
  "PAID",
  "FAILED",
  "EXPIRED",
  "REFUNDED",
  "PARTIAL_REFUNDED",
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: "Pending",
  PAID: "Paid",
  FAILED: "Failed",
  EXPIRED: "Expired",
  REFUNDED: "Refunded",
  PARTIAL_REFUNDED: "Partially refunded",
};

export const PRODUCT_STATUSES = ["DRAFT", "ACTIVE", "ARCHIVED"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const REVIEW_STATUSES = ["PENDING", "APPROVED", "HIDDEN"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const USER_STATUSES = ["ACTIVE", "SUSPENDED"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const STAFF_ROLES = ["SUPER_ADMIN", "ADMIN", "WAREHOUSE_STAFF", "CUSTOMER_SERVICE"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Super admin",
  ADMIN: "Admin",
  WAREHOUSE_STAFF: "Warehouse staff",
  CUSTOMER_SERVICE: "Customer service",
  CUSTOMER: "Customer",
};

export const PAYMENT_CHANNEL_GROUPS = [
  { value: "ALL", label: "All payment methods", hint: "Virtual account, e-wallet, QRIS and card options enabled on the gateway" },
  { value: "VA", label: "Bank transfer / virtual account", hint: "BCA, BNI, BRI, Permata, Mandiri and other banks" },
  { value: "EWALLET", label: "E-wallet", hint: "GoPay, ShopeePay" },
  { value: "QRIS", label: "QRIS", hint: "Scan with any QRIS-enabled banking or wallet app" },
] as const;

export type PaymentChannelGroup = (typeof PAYMENT_CHANNEL_GROUPS)[number]["value"];

export const PAYMENT_CHANNEL_VALUES: Record<PaymentChannelGroup, string[] | undefined> = {
  ALL: undefined,
  VA: ["bca_va", "bni_va", "bri_va", "permata_va", "other_va", "echannel"],
  EWALLET: ["gopay", "shopeepay"],
  QRIS: ["qris"],
};

export const NOTIFICATION_TYPES = [
  "ORDER",
  "PAYMENT",
  "INVENTORY",
  "SHIPMENT",
  "ACCOUNT",
  "REVIEW",
  "SYSTEM",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const SHIPMENT_STATUSES = ["PENDING", "PICKED_UP", "IN_TRANSIT", "DELIVERED", "RETURNED"] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const RETURN_STATUSES = ["REQUESTED", "APPROVED", "REJECTED", "REFUNDED"] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? { message?: string } : { data: T; message?: string }))
  | { ok: false; error: string; fieldErrors?: Record<string, string> };
