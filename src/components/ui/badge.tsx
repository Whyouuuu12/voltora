import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import type { OrderStatus, PaymentStatus, ProductStatus, ReviewStatus, ReturnStatus, ShipmentStatus } from "@/lib/types";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap", {
  variants: {
    tone: {
      neutral: "bg-surface text-muted ring-1 ring-line",
      info: "bg-brand-50 text-brand-700 ring-1 ring-brand-100",
      success: "bg-success-bg text-success ring-1 ring-success/20",
      warning: "bg-warning-bg text-warning ring-1 ring-warning/20",
      danger: "bg-danger-bg text-danger ring-1 ring-danger/20",
      navy: "bg-navy-900 text-white",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ className, tone, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

const ORDER_TONES: Record<OrderStatus, NonNullable<VariantProps<typeof badgeVariants>["tone"]>> = {
  PENDING_PAYMENT: "warning",
  PAID: "info",
  PROCESSING: "info",
  PACKED: "info",
  SHIPPED: "info",
  DELIVERED: "success",
  COMPLETED: "success",
  CANCELLED: "neutral",
  REFUNDED: "danger",
};

export function OrderStatusBadge({ status, label }: { status: string; label: string }) {
  return <Badge tone={ORDER_TONES[status as OrderStatus] ?? "neutral"}>{label}</Badge>;
}

const PAYMENT_TONES: Record<PaymentStatus, NonNullable<VariantProps<typeof badgeVariants>["tone"]>> = {
  PENDING: "warning",
  PAID: "success",
  FAILED: "danger",
  EXPIRED: "neutral",
  REFUNDED: "danger",
  PARTIAL_REFUNDED: "warning",
};

export function PaymentStatusBadge({ status, label }: { status: string; label: string }) {
  return <Badge tone={PAYMENT_TONES[status as PaymentStatus] ?? "neutral"}>{label}</Badge>;
}

const PRODUCT_TONES: Record<ProductStatus, NonNullable<VariantProps<typeof badgeVariants>["tone"]>> = {
  DRAFT: "neutral",
  ACTIVE: "success",
  ARCHIVED: "warning",
};

export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  return <Badge tone={PRODUCT_TONES[status]}>{status.charAt(0) + status.slice(1).toLowerCase()}</Badge>;
}

const REVIEW_TONES: Record<ReviewStatus, NonNullable<VariantProps<typeof badgeVariants>["tone"]>> = {
  PENDING: "warning",
  APPROVED: "success",
  HIDDEN: "neutral",
};

export function ReviewStatusBadge({ status }: { status: ReviewStatus }) {
  return <Badge tone={REVIEW_TONES[status]}>{status.charAt(0) + status.slice(1).toLowerCase()}</Badge>;
}

const SHIPMENT_TONES: Record<ShipmentStatus, NonNullable<VariantProps<typeof badgeVariants>["tone"]>> = {
  PENDING: "warning",
  PICKED_UP: "info",
  IN_TRANSIT: "info",
  DELIVERED: "success",
  RETURNED: "neutral",
};

export function ShipmentStatusBadge({ status }: { status: ShipmentStatus }) {
  const label = status === "PICKED_UP" ? "Picked up" : status === "IN_TRANSIT" ? "In transit" : status.charAt(0) + status.slice(1).toLowerCase();
  return <Badge tone={SHIPMENT_TONES[status] ?? "neutral"}>{label}</Badge>;
}

const RETURN_TONES: Record<ReturnStatus, NonNullable<VariantProps<typeof badgeVariants>["tone"]>> = {
  REQUESTED: "warning",
  APPROVED: "info",
  REJECTED: "neutral",
  REFUNDED: "success",
};

export function ReturnStatusBadge({ status }: { status: ReturnStatus }) {
  return <Badge tone={RETURN_TONES[status] ?? "neutral"}>{status.charAt(0) + status.slice(1).toLowerCase()}</Badge>;
}
