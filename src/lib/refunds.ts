import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { DomainError } from "./action-utils";
import { refundMidtransTransaction } from "./midtrans";
import { notifyUser } from "./notifications";
import { formatIDR } from "./utils";

export interface RefundInput {
  orderId: string;
  amount: number;
  reason: string;
  actor: { id: string; email: string; name?: string };
  /** Optional return request to mark as REFUNDED in the same transaction. */
  returnRequestId?: string;
  adminNote?: string;
}

export interface RefundOutcome {
  orderNumber: string;
  orderId: string;
  userId: string;
  amount: number;
  partial: boolean;
  restocked: boolean;
  provider: "MIDTRANS" | "MOCK";
}

/**
 * Refunds a paid order (full or partial) and restocks deducted inventory once.
 * For Midtrans payments the gateway refund is requested first; the database is
 * only updated after the gateway accepts it, so the two never drift silently.
 */
export async function processOrderRefund(input: RefundInput): Promise<RefundOutcome> {
  const pre = await prisma.order.findUnique({
    where: { id: input.orderId },
    select: {
      id: true,
      orderNumber: true,
      grandTotal: true,
      status: true,
      payment: { select: { id: true, status: true, amount: true, refundAmount: true, provider: true, providerOrderId: true } },
    },
  });
  if (!pre) throw new DomainError("Order not found");
  if (!pre.payment) throw new DomainError("This order has no payment record to refund");
  if (pre.payment.status !== "PAID" && pre.payment.status !== "PARTIAL_REFUNDED") {
    throw new DomainError("Only paid orders can be refunded. If payment is still pending, cancel the order instead.");
  }
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new DomainError("Enter a refund amount greater than zero");
  const alreadyRefunded = pre.payment.refundAmount ?? 0;
  const remaining = pre.payment.amount - (pre.payment.status === "PARTIAL_REFUNDED" ? alreadyRefunded : 0);
  if (input.amount > remaining) {
    throw new DomainError(`Refund cannot exceed the remaining paid amount of ${formatIDR(Math.max(0, remaining))}`);
  }

  if (pre.payment.provider === "MIDTRANS") {
    if (!pre.payment.providerOrderId) throw new DomainError("This payment is missing its gateway reference and cannot be refunded automatically");
    try {
      await refundMidtransTransaction({
        providerOrderId: pre.payment.providerOrderId,
        amount: input.amount,
        reason: input.reason,
      });
    } catch (error) {
      console.error("[refund] gateway refund failed", pre.orderNumber, error);
      throw new DomainError("The payment gateway rejected the refund. Check the Midtrans dashboard for this transaction, then try again.");
    }
  }

  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "orders" WHERE "id" = ${pre.id}::uuid FOR UPDATE`);
    const order = await tx.order.findUniqueOrThrow({
      where: { id: pre.id },
      include: { items: true, payment: true },
    });
    const payment = order.payment;
    if (!payment || (payment.status !== "PAID" && payment.status !== "PARTIAL_REFUNDED")) {
      throw new DomainError("This payment was already refunded or is no longer refundable");
    }
    const already = payment.refundAmount ?? 0;
    const totalRefunded = already + input.amount;
    if (totalRefunded > payment.amount) throw new DomainError("Refund exceeds the paid amount");

    const now = new Date();
    const fullyRefunded = totalRefunded >= payment.amount;
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: fullyRefunded ? "REFUNDED" : "PARTIAL_REFUNDED",
        refundAmount: totalRefunded,
        refundedAt: now,
      },
    });

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: "REFUNDED",
        ...(order.stockDeductedAt && !order.stockReleasedAt ? { stockReleasedAt: now } : {}),
      },
    });

    // Restock items only if stock was actually deducted from on-hand quantity and not yet returned.
    let restocked = false;
    if (order.stockDeductedAt && !order.stockReleasedAt) {
      for (const item of order.items) {
        const rows = await tx.$queryRaw<{ quantity: number }[]>(Prisma.sql`
          UPDATE "inventory"
          SET "quantity" = "quantity" + ${item.quantity}, "updatedAt" = NOW()
          WHERE "productId" = ${item.productId}::uuid
          RETURNING "quantity"
        `);
        if (rows.length === 1) {
          await tx.inventoryMovement.create({
            data: {
              productId: item.productId,
              type: "RETURN",
              quantity: item.quantity,
              quantityAfter: rows[0]!.quantity,
              referenceType: "ORDER",
              referenceId: order.id,
              note: `Refund restock for ${order.orderNumber}`,
              createdById: input.actor.id,
            },
          });
        }
      }
      restocked = true;
    }

    if (input.returnRequestId) {
      await tx.returnRequest.updateMany({
        where: { id: input.returnRequestId, orderId: order.id },
        data: {
          status: "REFUNDED",
          refundAmount: { increment: input.amount },
          adminNote: input.adminNote ?? null,
          resolvedById: input.actor.id,
        },
      });
    }

    const summary = `Refunded ${formatIDR(input.amount)} for ${order.orderNumber}${fullyRefunded ? "" : " (partial)"}: ${input.reason}`;
    await tx.auditLog.create({
      data: {
        actorId: input.actor.id,
        actorEmail: input.actor.email,
        action: "ORDER_REFUNDED",
        entityType: "Order",
        entityId: order.id,
        summary,
        metadata: { amount: input.amount, totalRefunded, reason: input.reason, returnRequestId: input.returnRequestId ?? null },
      },
    });

    await notifyUser(tx, order.userId, {
      type: "PAYMENT",
      title: fullyRefunded ? "Refund processed" : "Partial refund processed",
      message: `We refunded ${formatIDR(input.amount)} for order ${order.orderNumber}. Depending on your bank or wallet, funds arrive within 1 to 14 business days.`,
      link: `/account/orders/${order.id}`,
    });

    return { orderNumber: order.orderNumber, orderId: order.id, userId: order.userId, amount: input.amount, partial: !fullyRefunded, restocked, provider: payment.provider };
  });

  return outcome;
}
