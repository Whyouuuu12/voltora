"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/auth";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions";
import { DomainError, fieldErrorsFromZod, formString, toFailure } from "@/lib/action-utils";
import { writeAudit } from "@/lib/audit";
import { canTransition } from "@/lib/order-status";
import { releaseReservationTx } from "@/lib/order-service";
import { notifyUser } from "@/lib/notifications";
import { processOrderRefund } from "@/lib/refunds";
import { formatIDR } from "@/lib/utils";
import type { ActionResult } from "@/lib/types";

type Tx = Prisma.TransactionClient;

function revalidateOrder(orderId: string) {
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath(`/account/orders/${orderId}`);
  revalidatePath("/account/orders");
  revalidatePath("/admin");
}

const ADVANCE_TARGETS = ["PROCESSING", "PACKED", "DELIVERED", "COMPLETED"] as const;
type AdvanceTarget = (typeof ADVANCE_TARGETS)[number];

const ADVANCE_PERMISSION: Record<AdvanceTarget, PermissionKey> = {
  PROCESSING: PERMISSIONS.ORDERS_PACK,
  PACKED: PERMISSIONS.ORDERS_PACK,
  DELIVERED: PERMISSIONS.ORDERS_SHIP,
  COMPLETED: PERMISSIONS.ORDERS_MANAGE,
};

const ADVANCE_COPY: Record<AdvanceTarget, { title: string; message: (orderNumber: string) => string }> = {
  PROCESSING: { title: "Order is being processed", message: (n) => `We started preparing order ${n} for shipment.` },
  PACKED: { title: "Order packed", message: (n) => `Order ${n} is packed and waiting for courier pickup.` },
  DELIVERED: { title: "Order delivered", message: (n) => `Order ${n} was delivered. Confirm receipt in your account to complete the order.` },
  COMPLETED: { title: "Order completed", message: (n) => `Order ${n} is complete. Thank you for shopping with Voltora. You can now leave a review.` },
};

export async function advanceOrderAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const target = formString(formData, "toStatus") as AdvanceTarget;
    if (!ADVANCE_TARGETS.includes(target)) throw new DomainError("Unknown order status");
    const staff = await authorize(ADVANCE_PERMISSION[target]);
    const orderId = z.string().uuid().parse(formString(formData, "orderId"));

    const outcome = await prisma.$transaction(async (tx: Tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "orders" WHERE "id" = ${orderId}::uuid FOR UPDATE`);
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, shipments: { orderBy: { createdAt: "desc" }, take: 1 } },
      });
      if (!order) throw new DomainError("Order not found");
      if (!canTransition(order.status, target)) {
        throw new DomainError(`An order that is ${order.status.toLowerCase().replace(/_/g, " ")} cannot move to ${target.toLowerCase()}.`);
      }
      const now = new Date();
      const data: Prisma.OrderUpdateInput = { status: target };
      if (target === "PACKED") data.packedAt = now;
      if (target === "DELIVERED") {
        data.deliveredAt = now;
        const shipment = order.shipments[0];
        if (shipment) {
          await tx.shipment.update({ where: { id: shipment.id }, data: { status: "DELIVERED", deliveredAt: now } });
          await tx.shipmentEvent.create({
            data: { shipmentId: shipment.id, status: "DELIVERED", note: "Delivered to recipient" },
          });
        }
      }
      if (target === "COMPLETED") data.completedAt = now;
      await tx.order.update({ where: { id: order.id }, data });
      const copy = ADVANCE_COPY[target];
      await notifyUser(tx, order.userId, {
        type: target === "DELIVERED" ? "SHIPMENT" : "ORDER",
        title: copy.title,
        message: copy.message(order.orderNumber),
        link: `/account/orders/${order.id}`,
      });
      return { orderNumber: order.orderNumber, from: order.status, userId: order.userId };
    });

    await writeAudit({
      actor: staff,
      action: "ORDER_STATUS_CHANGED",
      entityType: "Order",
      entityId: orderId,
      summary: `Order ${outcome.orderNumber}: ${outcome.from} -> ${target} by ${staff.email}`,
    });
    revalidateOrder(orderId);
    return { ok: true, message: `Order moved to ${target.toLowerCase()}.` };
  } catch (error) {
    return toFailure(error);
  }
}

const shipSchema = z.object({
  orderId: z.string().uuid(),
  courier: z.string().trim().min(2, "Courier name is required").max(60),
  trackingNumber: z.string().trim().min(3, "Tracking number is required").max(80),
  note: z.string().trim().max(200).optional(),
});

export async function shipOrderAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.ORDERS_SHIP);
    const parsed = shipSchema.safeParse({
      orderId: formString(formData, "orderId"),
      courier: formString(formData, "courier"),
      trackingNumber: formString(formData, "trackingNumber"),
      note: formString(formData, "note") || undefined,
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;

    const outcome = await prisma.$transaction(async (tx: Tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "orders" WHERE "id" = ${input.orderId}::uuid FOR UPDATE`);
      const order = await tx.order.findUnique({
        where: { id: input.orderId },
        include: { items: true, shipments: { orderBy: { createdAt: "desc" }, take: 1 } },
      });
      if (!order) throw new DomainError("Order not found");
      if (order.status !== "PACKED") {
        throw new DomainError(
          order.status === "PAID" || order.status === "PROCESSING"
            ? "Move the order through Processing and Packed before shipping it."
            : "Only packed orders can be shipped.",
        );
      }
      const now = new Date();
      const address = [order.shippingLine1, order.shippingLine2, order.shippingCity, order.shippingProvince, order.shippingPostalCode, order.shippingCountry]
        .filter(Boolean)
        .join(", ");
      const weight = order.items.reduce((sum, item) => sum + item.quantity, 0);
      const existing = order.shipments[0];
      let shipmentId: string;
      if (existing) {
        await tx.shipment.update({
          where: { id: existing.id },
          data: {
            trackingNumber: input.trackingNumber,
            courier: input.courier,
            service: order.shippingMethodName,
            status: "IN_TRANSIT",
            shippedAt: now,
          },
        });
        shipmentId = existing.id;
      } else {
        const created = await tx.shipment.create({
          data: {
            orderId: order.id,
            trackingNumber: input.trackingNumber,
            courier: input.courier,
            service: order.shippingMethodName,
            status: "IN_TRANSIT",
            recipientName: order.shippingRecipient,
            phone: order.shippingPhone,
            address,
            weightGram: weight,
            cost: order.shippingCost,
            shippedAt: now,
          },
        });
        shipmentId = created.id;
      }
      await tx.shipmentEvent.create({
        data: {
          shipmentId,
          status: "IN_TRANSIT",
          note: input.note ?? `Handed to ${input.courier} (${input.trackingNumber})`,
        },
      });
      await tx.order.update({ where: { id: order.id }, data: { status: "SHIPPED", shippedAt: now } });
      await notifyUser(tx, order.userId, {
        type: "SHIPMENT",
        title: "Order shipped",
        message: `Order ${order.orderNumber} is on its way with ${input.courier}. Tracking number: ${input.trackingNumber}.`,
        link: `/account/orders/${order.id}`,
      });
      return { orderNumber: order.orderNumber };
    });

    await writeAudit({
      actor: staff,
      action: "ORDER_SHIPPED",
      entityType: "Order",
      entityId: input.orderId,
      summary: `Order ${outcome.orderNumber} shipped via ${input.courier} (${input.trackingNumber})`,
    });
    revalidateOrder(input.orderId);
    return { ok: true, message: "Shipment recorded and customer notified." };
  } catch (error) {
    return toFailure(error);
  }
}

const EVENT_STATUSES = ["PICKED_UP", "IN_TRANSIT", "DELIVERED", "RETURNED"] as const;
const eventSchema = z.object({
  orderId: z.string().uuid(),
  status: z.enum(EVENT_STATUSES),
  note: z.string().trim().min(2, "Add a short tracking update").max(200),
  location: z.string().trim().max(80).optional(),
});

export async function addShipmentEventAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.ORDERS_SHIP);
    const parsed = eventSchema.safeParse({
      orderId: formString(formData, "orderId"),
      status: formString(formData, "status"),
      note: formString(formData, "note"),
      location: formString(formData, "location") || undefined,
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;

    await prisma.$transaction(async (tx: Tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "orders" WHERE "id" = ${input.orderId}::uuid FOR UPDATE`);
      const order = await tx.order.findUnique({
        where: { id: input.orderId },
        include: { shipments: { orderBy: { createdAt: "desc" }, take: 1 } },
      });
      if (!order) throw new DomainError("Order not found");
      const shipment = order.shipments[0];
      if (!shipment) throw new DomainError("Record the shipment first before adding tracking updates.");
      if (order.status !== "SHIPPED") throw new DomainError("Tracking updates can only be added while the order is shipped.");

      const now = new Date();
      await tx.shipmentEvent.create({
        data: { shipmentId: shipment.id, status: input.status, note: input.note, location: input.location ?? null },
      });
      const shipmentData: Prisma.ShipmentUpdateInput = { status: input.status };
      if (input.status === "DELIVERED") shipmentData.deliveredAt = now;
      await tx.shipment.update({ where: { id: shipment.id }, data: shipmentData });

      if (input.status === "DELIVERED") {
        await tx.order.update({ where: { id: order.id }, data: { status: "DELIVERED", deliveredAt: now } });
        await notifyUser(tx, order.userId, {
          type: "SHIPMENT",
          title: "Order delivered",
          message: `Order ${order.orderNumber} was delivered. Confirm receipt in your account to complete the order.`,
          link: `/account/orders/${order.id}`,
        });
      } else if (input.status === "RETURNED") {
        await notifyUser(tx, order.userId, {
          type: "SHIPMENT",
          title: "Delivery returned to sender",
          message: `The courier returned order ${order.orderNumber} to us. Our team will contact you about redelivery or a refund.`,
          link: `/account/orders/${order.id}`,
        });
      } else {
        await notifyUser(tx, order.userId, {
          type: "SHIPMENT",
          title: "Shipment update",
          message: `Order ${order.orderNumber}: ${input.note}`,
          link: `/account/orders/${order.id}`,
        });
      }
    });

    await writeAudit({
      actor: staff,
      action: "SHIPMENT_EVENT_ADDED",
      entityType: "Order",
      entityId: input.orderId,
      summary: `Tracking update ${input.status}${input.location ? ` at ${input.location}` : ""}: ${input.note}`,
    });
    revalidateOrder(input.orderId);
    return { ok: true, message: "Tracking update added." };
  } catch (error) {
    return toFailure(error);
  }
}

const cancelSchema = z.object({
  orderId: z.string().uuid(),
  reason: z.string().trim().min(3, "Give a short reason for cancelling").max(200),
});

export async function adminCancelOrderAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.ORDERS_CANCEL);
    const parsed = cancelSchema.safeParse({ orderId: formString(formData, "orderId"), reason: formString(formData, "reason") });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;

    const outcome = await prisma.$transaction(async (tx: Tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "orders" WHERE "id" = ${input.orderId}::uuid FOR UPDATE`);
      const order = await tx.order.findUnique({
        where: { id: input.orderId },
        include: { items: true, payment: true },
      });
      if (!order) throw new DomainError("Order not found");
      if (order.payment?.status === "PAID" || order.payment?.status === "PARTIAL_REFUNDED") {
        throw new DomainError("This order is already paid. Use Refund instead of cancelling.");
      }
      if (order.status !== "PENDING_PAYMENT") {
        throw new DomainError("Only orders awaiting payment can be cancelled. Refund paid orders instead.");
      }
      const now = new Date();
      await releaseReservationTx(tx, order, `Cancelled by staff for ${order.orderNumber}`);
      if (order.payment && order.payment.status === "PENDING") {
        await tx.payment.update({ where: { id: order.payment.id }, data: { status: "EXPIRED" } });
      }
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancelReason: `Cancelled by Voltora: ${input.reason}`,
          stockReleasedAt: now,
        },
      });
      await notifyUser(tx, order.userId, {
        type: "ORDER",
        title: "Order cancelled",
        message: `Order ${order.orderNumber} was cancelled by our team: ${input.reason}. Reserved stock was released.`,
        link: `/account/orders/${order.id}`,
      });
      return { orderNumber: order.orderNumber };
    });

    await writeAudit({
      actor: staff,
      action: "ORDER_CANCELLED",
      entityType: "Order",
      entityId: input.orderId,
      summary: `Order ${outcome.orderNumber} cancelled by staff: ${input.reason}`,
    });
    revalidateOrder(input.orderId);
    return { ok: true, message: "Order cancelled and reserved stock released." };
  } catch (error) {
    return toFailure(error);
  }
}

const refundSchema = z.object({
  orderId: z.string().uuid(),
  amount: z.string().trim().optional(),
  reason: z.string().trim().min(5, "Explain why this refund is being issued").max(300),
});

export async function adminRefundOrderAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.ORDERS_REFUND);
    const orderId = z.string().uuid().parse(formString(formData, "orderId"));
    const order = await prisma.order.findUnique({ where: { id: orderId }, select: { grandTotal: true, payment: { select: { refundAmount: true, status: true, amount: true } } } });
    if (!order) throw new DomainError("Order not found");
    const defaultAmount = order.payment ? order.payment.amount - (order.payment.status === "PARTIAL_REFUNDED" ? (order.payment.refundAmount ?? 0) : 0) : order.grandTotal;
    const parsed = refundSchema.safeParse({
      orderId,
      amount: formString(formData, "amount") || String(Math.max(0, defaultAmount)),
      reason: formString(formData, "reason"),
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const amount = Number((parsed.data.amount ?? "").replace(/[^\d]/g, ""));
    if (!Number.isInteger(amount) || amount <= 0) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { amount: "Enter a refund amount in whole rupiah." } };
    }

    const outcome = await processOrderRefund({ orderId, amount, reason: parsed.data.reason, actor: staff });
    revalidateOrder(orderId);
    revalidatePath("/admin/customers");
    return {
      ok: true,
      message: `Refunded ${formatIDR(outcome.amount)} for ${outcome.orderNumber}${outcome.partial ? " (partial)" : ""}${outcome.restocked ? ". Stock returned to inventory." : "."}`,
    };
  } catch (error) {
    return toFailure(error);
  }
}

const resolveReturnSchema = z.object({
  returnId: z.string().uuid(),
  decision: z.enum(["APPROVE", "REJECT", "REFUND"]),
  adminNote: z.string().trim().max(300).optional(),
  refundAmount: z.string().trim().optional(),
});

export async function resolveReturnAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.ORDERS_REFUND);
    const parsed = resolveReturnSchema.safeParse({
      returnId: formString(formData, "returnId"),
      decision: formString(formData, "decision"),
      adminNote: formString(formData, "adminNote") || undefined,
      refundAmount: formString(formData, "refundAmount") || undefined,
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;

    const ret = await prisma.returnRequest.findUnique({
      where: { id: input.returnId },
      include: { order: { select: { id: true, orderNumber: true, userId: true, grandTotal: true, payment: { select: { status: true, amount: true, refundAmount: true } } } } },
    });
    if (!ret) throw new DomainError("Return request not found");

    if (input.decision === "APPROVE" || input.decision === "REJECT") {
      if (ret.status !== "REQUESTED") throw new DomainError(`This return request is already ${ret.status.toLowerCase()}.`);
      const status = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
      await prisma.$transaction(async (tx: Tx) => {
        await tx.returnRequest.update({
          where: { id: ret.id },
          data: { status, adminNote: input.adminNote ?? null, resolvedById: staff.id },
        });
        await notifyUser(tx, ret.order.userId, {
          type: "ORDER",
          title: status === "APPROVED" ? "Return request approved" : "Return request update",
          message:
            status === "APPROVED"
              ? `Your return request for order ${ret.order.orderNumber} was approved.${input.adminNote ? ` Note from our team: ${input.adminNote}` : ""} We will follow up with return instructions.`
              : `Your return request for order ${ret.order.orderNumber} was declined.${input.adminNote ? ` Reason: ${input.adminNote}` : ""}`,
          link: `/account/orders/${ret.order.id}`,
        });
      });
      await writeAudit({
        actor: staff,
        action: "RETURN_RESOLVED",
        entityType: "ReturnRequest",
        entityId: ret.id,
        summary: `Return for ${ret.order.orderNumber} ${status.toLowerCase()} by ${staff.email}${input.adminNote ? `: ${input.adminNote}` : ""}`,
      });
      revalidateOrder(ret.order.id);
      revalidatePath("/admin/orders");
      return { ok: true, message: `Return request ${status.toLowerCase()}.` };
    }

    if (ret.status === "REFUNDED" || ret.status === "REJECTED") {
      throw new DomainError(`This return request is already ${ret.status.toLowerCase()} and cannot be refunded.`);
    }
    const payment = ret.order.payment;
    if (!payment) throw new DomainError("This order has no payment record to refund");
    const remaining = payment.amount - (payment.status === "PARTIAL_REFUNDED" ? (payment.refundAmount ?? 0) : 0);
    const rawAmount = input.refundAmount ? input.refundAmount.replace(/[^\d]/g, "") : String(Math.max(0, remaining));
    const amount = Number(rawAmount);
    if (!Number.isInteger(amount) || amount <= 0) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { refundAmount: "Enter a refund amount in whole rupiah." } };
    }
    const reason = input.adminNote ?? `Return request approved for order ${ret.order.orderNumber}`;
    const outcome = await processOrderRefund({
      orderId: ret.order.id,
      amount,
      reason,
      actor: staff,
      returnRequestId: ret.id,
      adminNote: input.adminNote,
    });
    revalidateOrder(ret.order.id);
    revalidatePath("/admin/orders");
    return {
      ok: true,
      message: `Refunded ${formatIDR(outcome.amount)} for ${outcome.orderNumber}${outcome.partial ? " (partial)" : ""} and marked the return as refunded.`,
    };
  } catch (error) {
    return toFailure(error);
  }
}
