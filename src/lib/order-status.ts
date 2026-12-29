import type { OrderStatus } from "./types";
import type { PermissionKey } from "./permissions";

/**
 * Allowed order status transitions. Anything not listed here is rejected by the
 * backend, regardless of which button the UI shows.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  // Unpaid orders can only be confirmed by payment or cancelled (stock released).
  PENDING_PAYMENT: ["PAID", "CANCELLED"],
  // Once money is captured, the only way out before shipment is a refund. This
  // prevents staff from cancelling a paid order without returning the money.
  PAID: ["PROCESSING", "REFUNDED"],
  PROCESSING: ["PACKED", "REFUNDED"],
  PACKED: ["SHIPPED", "REFUNDED"],
  SHIPPED: ["DELIVERED", "REFUNDED"],
  DELIVERED: ["COMPLETED", "REFUNDED"],
  COMPLETED: ["REFUNDED"],
  CANCELLED: [],
  REFUNDED: [],
};

export const TRANSITION_PERMISSIONS: Partial<Record<`${OrderStatus}->${OrderStatus}`, PermissionKey[]>> = {
  "PENDING_PAYMENT->CANCELLED": ["orders.cancel", "orders.manage"],
  "PAID->PROCESSING": ["orders.manage", "orders.pack"],
  "PAID->REFUNDED": ["orders.refund"],
  "PROCESSING->PACKED": ["orders.pack", "orders.manage"],
  "PROCESSING->REFUNDED": ["orders.refund"],
  "PACKED->SHIPPED": ["orders.ship", "orders.manage"],
  "PACKED->REFUNDED": ["orders.refund"],
  "SHIPPED->DELIVERED": ["orders.ship", "orders.manage"],
  "SHIPPED->REFUNDED": ["orders.refund"],
  "DELIVERED->COMPLETED": ["orders.manage"],
  "DELIVERED->REFUNDED": ["orders.refund"],
  "COMPLETED->REFUNDED": ["orders.refund"],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return (ORDER_TRANSITIONS[from] ?? []).includes(to);
}

export function nextStatuses(from: OrderStatus): OrderStatus[] {
  return ORDER_TRANSITIONS[from] ?? [];
}

export class OrderTransitionError extends Error {
  constructor(
    public from: OrderStatus,
    public to: OrderStatus,
    message?: string,
  ) {
    super(message ?? `Order cannot move from ${from} to ${to}`);
    this.name = "OrderTransitionError";
  }
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) throw new OrderTransitionError(from, to);
}

export function permissionsForTransition(from: OrderStatus, to: OrderStatus): PermissionKey[] {
  const key = `${from}->${to}` as const;
  return TRANSITION_PERMISSIONS[key] ?? [];
}

/** Staff-facing transitions only (excludes webhook-driven PENDING_PAYMENT -> PAID). */
export function staffTransitionsFor(from: OrderStatus, permissions: string[]): OrderStatus[] {
  return nextStatuses(from).filter((to) => {
    if (from === "PENDING_PAYMENT" && to === "PAID") return false;
    const required = permissionsForTransition(from, to);
    if (required.length === 0) return false;
    return required.some((p) => permissions.includes(p));
  });
}
