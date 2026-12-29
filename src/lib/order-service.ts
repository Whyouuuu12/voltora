import "server-only";
import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { prisma } from "./db";
import { DomainError } from "./action-utils";
import { effectivePrice, evaluateCoupon, calculateOrderTotals, type CouponLike } from "./pricing";
import { effectiveExpiryMinutes, getSettings } from "./settings";
import { shippingEtaLabel } from "./shipping";
import { generateOrderNumber } from "./utils";
import {
  PAYMENT_CHANNEL_VALUES,
  type OrderStatus,
  type PaymentChannelGroup,
  type PaymentStatus,
} from "./types";
import {
  createSnapTransaction,
  fetchMidtransStatus,
  resolvePaymentProvider,
  type SnapItem,
} from "./midtrans";
import { normalizeMidtransStatus, type NormalizedPaymentStatus } from "./payment-status";
import {
  ADMIN_ROLES,
  FULFILLMENT_ROLES,
  notifyRoles,
  notifyUser,
} from "./notifications";
import { sendEmail, type EmailMessage } from "./email";

type Tx = Prisma.TransactionClient;

function shortSuffix(): string {
  return randomBytes(2).toString("hex").toUpperCase();
}

// ---------------------------------------------------------------------------
// Stock reservation helpers
// ---------------------------------------------------------------------------

interface ReleaseLine {
  productId: string;
  productName: string;
  quantity: number;
}

/**
 * Releases reserved stock for an order exactly once. Must be called inside the
 * transaction that moves the order out of PENDING_PAYMENT.
 */
export async function releaseReservationTx(
  tx: Tx,
  order: { id: string; orderNumber: string; stockReleasedAt: Date | null; items: ReleaseLine[] },
  note: string,
): Promise<void> {
  if (order.stockReleasedAt) return;
  for (const item of order.items) {
    const rows = await tx.$queryRaw<{ quantity: number }[]>(Prisma.sql`
      UPDATE "inventory"
      SET "reserved" = "reserved" - ${item.quantity}, "updatedAt" = NOW()
      WHERE "productId" = ${item.productId}::uuid AND "reserved" >= ${item.quantity}
      RETURNING "quantity"
    `);
    if (rows.length !== 1) {
      console.error(`[inventory] reservation mismatch while releasing ${order.orderNumber} / ${item.productName}`);
      continue;
    }
    await tx.inventoryMovement.create({
      data: {
        productId: item.productId,
        type: "RELEASE",
        quantity: item.quantity,
        quantityAfter: rows[0]!.quantity,
        referenceType: "ORDER",
        referenceId: order.id,
        note,
      },
    });
  }
  // Unpaid orders never consumed their coupon: return the usage slot so the
  // quota is not burned by an abandoned or expired checkout.
  const usage = await tx.couponUsage.findUnique({ where: { orderId: order.id }, select: { id: true, couponId: true } });
  if (usage) {
    await tx.couponUsage.delete({ where: { id: usage.id } });
    await tx.coupon.updateMany({ where: { id: usage.couponId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
  }
}

// ---------------------------------------------------------------------------
// Place order (customer checkout)
// ---------------------------------------------------------------------------

export interface PlaceOrderInput {
  userId: string;
  userEmail: string;
  addressId: string;
  shippingMethodCode: string;
  paymentChannel: PaymentChannelGroup;
  notes?: string;
}

export async function placeOrder(input: PlaceOrderInput): Promise<{ orderId: string; orderNumber: string }> {
  const provider = resolvePaymentProvider();
  if (provider === "unconfigured") {
    throw new DomainError("Online payment is not configured yet. Please contact support.");
  }
  const settings = await getSettings();
  const expiryMinutes = effectiveExpiryMinutes(settings);
  const channelGroup: PaymentChannelGroup = PAYMENT_CHANNEL_GROUPS_SET.has(input.paymentChannel)
    ? input.paymentChannel
    : "ALL";

  const [address, method] = await Promise.all([
    prisma.address.findFirst({ where: { id: input.addressId, userId: input.userId, deletedAt: null } }),
    prisma.shippingMethod.findFirst({ where: { code: input.shippingMethodCode, isActive: true } }),
  ]);
  if (!address) throw new DomainError("Select a valid shipping address");
  if (!method) throw new DomainError("Select a valid shipping method");
  if (!PAYMENT_CHANNEL_VALUES[channelGroup]) throw new DomainError("Select a valid payment method");

  const created = await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.findFirst({
      where: { userId: input.userId },
      orderBy: { updatedAt: "desc" },
      include: {
        items: {
          include: {
            product: {
              include: {
                inventory: true,
                images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], take: 1 },
              },
            },
          },
        },
      },
    });
    if (!cart || cart.items.length === 0) throw new DomainError("Your cart is empty");

    let subtotal = 0;
    const pricedItems = cart.items.map((item) => {
      const product = item.product;
      if (product.status !== "ACTIVE" || product.deletedAt) {
        throw new DomainError(`${product.name} is no longer available. Remove it to continue.`);
      }
      const available = product.inventory ? product.inventory.quantity - product.inventory.reserved : 0;
      if (available < item.quantity) {
        throw new DomainError(`${product.name} only has ${Math.max(0, available)} unit(s) available`);
      }
      const unitPrice = effectivePrice(product.price, product.discountPrice);
      const lineTotal = unitPrice * item.quantity;
      subtotal += lineTotal;
      return { item, product, unitPrice, lineTotal };
    });

    let discountTotal = 0;
    let coupon: { id: string; code: string } | null = null;
    if (cart.couponCode) {
      const code = cart.couponCode.toUpperCase();
      const couponRow = await tx.coupon.findUnique({ where: { code } });
      const userUsageCount = couponRow
        ? await tx.couponUsage.count({ where: { couponId: couponRow.id, userId: input.userId } })
        : 0;
      const evaluation = evaluateCoupon(couponRow as CouponLike | null, { subtotal, userUsageCount });
      if (!evaluation.ok || !couponRow) throw new DomainError(evaluation.ok ? "Coupon is not valid" : evaluation.reason);
      discountTotal = evaluation.discount;
      // Conditional increment makes the global usage limit race-safe.
      const claimed = await tx.coupon.updateMany({
        where: {
          id: couponRow.id,
          isActive: true,
          deletedAt: null,
          ...(couponRow.usageLimit != null ? { usedCount: { lt: couponRow.usageLimit } } : {}),
        },
        data: { usedCount: { increment: 1 } },
      });
      if (claimed.count !== 1) throw new DomainError("Coupon usage limit has been reached");
      coupon = { id: couponRow.id, code: couponRow.code };
    }

    const totals = calculateOrderTotals({
      subtotal,
      discount: discountTotal,
      shippingCost: method.cost,
      taxEnabled: settings.tax.enabled,
      taxRatePercent: settings.tax.ratePercent,
    });

    const now = new Date();
    const orderNumber = generateOrderNumber(now);
    const expiresAt = new Date(now.getTime() + expiryMinutes * 60_000);

    const order = await tx.order.create({
      data: {
        orderNumber,
        userId: input.userId,
        status: "PENDING_PAYMENT",
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        shippingCost: totals.shippingCost,
        taxTotal: totals.taxTotal,
        grandTotal: totals.grandTotal,
        couponId: coupon?.id ?? null,
        couponCode: coupon?.code ?? null,
        shippingRecipient: address.recipientName,
        shippingPhone: address.phone,
        shippingLine1: address.line1,
        shippingLine2: address.line2,
        shippingCity: address.city,
        shippingProvince: address.province,
        shippingPostalCode: address.postalCode,
        shippingCountry: address.country,
        shippingMethodCode: method.code,
        shippingMethodName: method.name,
        shippingEta: shippingEtaLabel(method),
        notes: input.notes?.trim() ? input.notes.trim().slice(0, 500) : null,
        expiresAt,
      },
    });

    for (const { item, product, unitPrice, lineTotal } of pricedItems) {
      await tx.orderItem.create({
        data: {
          orderId: order.id,
          productId: product.id,
          productName: product.name,
          productSku: product.sku,
          productImage: product.images[0]?.url ?? null,
          unitPrice,
          purchasePrice: product.purchasePrice,
          quantity: item.quantity,
          lineTotal,
        },
      });

      // Atomic reservation: only rows with enough unreserved stock are updated.
      // Concurrent checkouts for the last unit cannot both succeed.
      const affected = await tx.$executeRaw(Prisma.sql`
        UPDATE "inventory"
        SET "reserved" = "reserved" + ${item.quantity}, "updatedAt" = NOW()
        WHERE "productId" = ${product.id}::uuid AND ("quantity" - "reserved") >= ${item.quantity}
      `);
      if (affected !== 1) throw new DomainError(`${product.name} just went out of stock. Please update your cart.`);
      const inv = await tx.inventory.findUnique({ where: { productId: product.id }, select: { quantity: true } });
      await tx.inventoryMovement.create({
        data: {
          productId: product.id,
          type: "RESERVATION",
          quantity: item.quantity,
          quantityAfter: inv?.quantity ?? 0,
          referenceType: "ORDER",
          referenceId: order.id,
          note: `Reserved for ${orderNumber}`,
          createdById: input.userId,
        },
      });
    }

    if (coupon) {
      await tx.couponUsage.create({
        data: { couponId: coupon.id, userId: input.userId, orderId: order.id, discountAmount: totals.discountTotal },
      });
    }

    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({ where: { id: cart.id }, data: { couponCode: null } });

    await tx.payment.create({
      data: {
        orderId: order.id,
        provider: provider === "midtrans" ? "MIDTRANS" : "MOCK",
        status: "PENDING",
        amount: totals.grandTotal,
        paymentChannel: channelGroup,
        expiredAt: expiresAt,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: input.userId,
        actorEmail: input.userEmail,
        action: "ORDER_CREATED",
        entityType: "Order",
        entityId: order.id,
        summary: `Order ${orderNumber} placed, total ${totals.grandTotal} IDR`,
      },
    });

    await notifyRoles(
      ADMIN_ROLES,
      {
        type: "ORDER",
        title: "New order placed",
        message: `Order ${orderNumber} was placed and is awaiting payment.`,
        link: `/admin/orders/${order.id}`,
      },
      tx,
    );

    return { orderId: order.id, orderNumber, grandTotal: totals.grandTotal, expiresAt };
  });

  await notifyUser(prisma, input.userId, {
    type: "ORDER",
    title: "Order created",
    message: `Order ${created.orderNumber} is waiting for payment. Complete payment before ${created.expiresAt.toLocaleString("en-GB", { timeZone: "Asia/Jakarta" })} WIB.`,
    link: `/account/orders/${created.orderId}`,
  });

  return { orderId: created.orderId, orderNumber: created.orderNumber };
}

const PAYMENT_CHANNEL_GROUPS_SET = new Set<string>(["ALL", "VA", "EWALLET", "QRIS"]);

// ---------------------------------------------------------------------------
// Payment initialization
// ---------------------------------------------------------------------------

export async function initializePayment(
  orderId: string,
  actor: { userId: string; isStaff?: boolean },
): Promise<{ redirectUrl: string }> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      payment: true,
      items: true,
      user: { select: { id: true, email: true, name: true, phone: true } },
    },
  });
  if (!order || (!actor.isStaff && order.userId !== actor.userId)) throw new DomainError("Order not found");
  if (!order.payment) throw new DomainError("Payment record is missing for this order");
  if (order.status !== "PENDING_PAYMENT") throw new DomainError("This order is not awaiting payment");

  const provider = resolvePaymentProvider();
  if (provider === "unconfigured") throw new DomainError("Online payment is not configured yet");

  if (order.expiresAt.getTime() <= Date.now()) {
    await applyPaymentResult({ orderId: order.id, status: "EXPIRED", source: "cron" });
    throw new DomainError("The payment window for this order has closed");
  }

  if (provider === "mock") {
    const providerOrderId = order.payment.providerOrderId ?? `${order.orderNumber}-MOCK`;
    const redirectUrl = `/checkout/simulate/${order.id}`;
    await prisma.payment.update({
      where: { orderId: order.id },
      data: {
        provider: "MOCK",
        providerOrderId,
        snapRedirectUrl: redirectUrl,
        expiredAt: order.expiresAt,
      },
    });
    return { redirectUrl };
  }

  if (order.payment.provider !== "MIDTRANS") {
    throw new DomainError("This order was created with a different payment provider");
  }
  if (order.payment.snapRedirectUrl && order.payment.providerOrderId) {
    return { redirectUrl: order.payment.snapRedirectUrl };
  }

  const settings = await getSettings();
  const expiryMinutes = Math.max(1, Math.ceil((order.expiresAt.getTime() - Date.now()) / 60_000));
  const providerOrderId = `${order.orderNumber}-${shortSuffix()}`;

  const items: SnapItem[] = order.items.map((item) => ({
    id: item.productSku,
    price: item.unitPrice,
    quantity: item.quantity,
    name: item.productName,
  }));
  if (order.shippingCost > 0) items.push({ id: "SHIPPING", price: order.shippingCost, quantity: 1, name: `Shipping (${order.shippingMethodName})` });
  if (order.taxTotal > 0) items.push({ id: "TAX", price: order.taxTotal, quantity: 1, name: `${settings.tax.label} ${settings.tax.ratePercent}%` });
  if (order.discountTotal > 0) items.push({ id: "DISCOUNT", price: -order.discountTotal, quantity: 1, name: `Discount ${order.couponCode ?? ""}`.trim() });

  const nameParts = order.user.name.trim().split(/\s+/);
  const snap = await createSnapTransaction({
    providerOrderId,
    amount: order.grandTotal,
    items,
    customer: {
      firstName: nameParts[0] ?? order.user.name,
      lastName: nameParts.slice(1).join(" ") || undefined,
      email: order.user.email,
      phone: order.shippingPhone ?? order.user.phone ?? undefined,
    },
    enabledPayments:
      PAYMENT_CHANNEL_VALUES[
        (PAYMENT_CHANNEL_GROUPS_SET.has(order.payment.paymentChannel ?? "") ? order.payment.paymentChannel : "ALL") as PaymentChannelGroup
      ],
    expiryMinutes,
    finishUrl: `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/account/orders/${order.id}`,
  });

  await prisma.payment.update({
    where: { orderId: order.id },
    data: {
      providerOrderId,
      snapToken: snap.token,
      snapRedirectUrl: snap.redirectUrl,
      expiredAt: order.expiresAt,
    },
  });
  return { redirectUrl: snap.redirectUrl };
}

// ---------------------------------------------------------------------------
// Payment result processing (webhook, mock simulator, expiry job, refunds)
// ---------------------------------------------------------------------------

export interface PaymentResultInput {
  providerOrderId?: string;
  orderId?: string;
  status: NormalizedPaymentStatus;
  transactionId?: string | null;
  paymentType?: string | null;
  raw?: unknown;
  source: "webhook" | "mock" | "cron" | "admin";
}

interface PaymentResultOutcome {
  outcome: string;
  orderId: string | null;
  email?: EmailMessage;
}

function idr(amount: number): string {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount);
}

export async function applyPaymentResult(input: PaymentResultInput): Promise<{ outcome: string; orderId: string | null }> {
  if (!input.providerOrderId && !input.orderId) throw new DomainError("Payment reference is missing");

  const result = await prisma.$transaction<PaymentResultOutcome>(async (tx) => {
    const found = input.providerOrderId
      ? await tx.payment.findUnique({ where: { providerOrderId: input.providerOrderId }, include: { order: true } })
      : null;
    const payment =
      found ?? (input.orderId ? await tx.payment.findUnique({ where: { orderId: input.orderId }, include: { order: true } }) : null);
    if (!payment) return { outcome: "not_found", orderId: null };

    // Serialize concurrent notifications for the same order.
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "orders" WHERE "id" = ${payment.orderId}::uuid FOR UPDATE`);
    const order = await tx.order.findUniqueOrThrow({
      where: { id: payment.orderId },
      include: { items: true, user: { select: { id: true, email: true, name: true } } },
    });
    const freshPayment = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
    const now = new Date();
    const raw = input.raw === undefined ? undefined : (input.raw as Prisma.InputJsonValue);
    const orderLink = `/account/orders/${order.id}`;

    if (input.status === "PENDING") return { outcome: "no_change", orderId: order.id };

    if (input.status === "PAID") {
      if (freshPayment.status === "PAID" || freshPayment.status === "REFUNDED" || freshPayment.status === "PARTIAL_REFUNDED") {
        return { outcome: "already_paid", orderId: order.id };
      }
      if (order.status === "CANCELLED" || order.status === "REFUNDED") {
        // Money arrived after the order was closed and stock released. Never
        // silently keep it: flag for a manual refund / re-fulfil decision.
        await tx.payment.update({
          where: { id: freshPayment.id },
          data: {
            status: "PAID",
            paidAt: freshPayment.paidAt ?? now,
            transactionId: input.transactionId ?? freshPayment.transactionId,
            paymentType: input.paymentType ?? freshPayment.paymentType,
            rawResponse: raw,
          },
        });
        await tx.auditLog.create({
          data: {
            actorEmail: order.user.email,
            action: "PAYMENT_LATE_SETTLEMENT",
            entityType: "Order",
            entityId: order.id,
            summary: `Payment settled after order ${order.orderNumber} was ${order.status}`,
          },
        });
        await notifyRoles(
          ADMIN_ROLES,
          {
            type: "PAYMENT",
            title: "Late payment received",
            message: `Order ${order.orderNumber} was ${order.status} when payment settled. Review and refund or re-fulfil manually.`,
            link: `/admin/orders/${order.id}`,
          },
          tx,
        );
        return { outcome: "late_payment", orderId: order.id };
      }
      if (order.status !== "PENDING_PAYMENT") return { outcome: "no_change", orderId: order.id };

      // Confirmed payment: convert reserved stock into an actual deduction.
      for (const item of order.items) {
        const rows = await tx.$queryRaw<{ quantity: number; reserved: number; minStock: number }[]>(Prisma.sql`
          UPDATE "inventory"
          SET "quantity" = "quantity" - ${item.quantity},
              "reserved" = "reserved" - ${item.quantity},
              "updatedAt" = NOW()
          WHERE "productId" = ${item.productId}::uuid
            AND "reserved" >= ${item.quantity}
            AND "quantity" >= ${item.quantity}
          RETURNING "quantity", "reserved", "minStock"
        `);
        if (rows.length !== 1) {
          throw new DomainError(`Stock reservation for ${item.productName} is no longer valid`);
        }
        const after = rows[0]!;
        await tx.inventoryMovement.create({
          data: {
            productId: item.productId,
            type: "SALE",
            quantity: item.quantity,
            quantityAfter: after.quantity,
            referenceType: "ORDER",
            referenceId: order.id,
            note: `Payment received for ${order.orderNumber}`,
            createdById: order.userId,
          },
        });
        if (after.quantity - after.reserved <= after.minStock) {
          await notifyRoles(
            FULFILLMENT_ROLES,
            {
              type: "INVENTORY",
              title: "Low stock alert",
              message: `${item.productName} has ${Math.max(0, after.quantity - after.reserved)} available unit(s) left (minimum ${after.minStock}).`,
              link: `/admin/inventory/${item.productId}`,
            },
            tx,
          );
        }
      }

      await tx.payment.update({
        where: { id: freshPayment.id },
        data: {
          status: "PAID",
          paidAt: now,
          transactionId: input.transactionId ?? freshPayment.transactionId,
          paymentType: input.paymentType ?? freshPayment.paymentType,
          rawResponse: raw,
        },
      });
      await tx.order.update({
        where: { id: order.id },
        data: { status: "PAID", paidAt: now, stockDeductedAt: now },
      });
      await tx.auditLog.create({
        data: {
          actorEmail: order.user.email,
          action: "PAYMENT_PAID",
          entityType: "Order",
          entityId: order.id,
          summary: `Payment confirmed for ${order.orderNumber} (${input.source})`,
        },
      });
      await notifyUser(tx, order.userId, {
        type: "PAYMENT",
        title: "Payment received",
        message: `We received ${idr(order.grandTotal)} for order ${order.orderNumber}. We are preparing it for shipment.`,
        link: orderLink,
      });
      await notifyRoles(
        ADMIN_ROLES,
        {
          type: "ORDER",
          title: "New paid order",
          message: `Order ${order.orderNumber} (${idr(order.grandTotal)}) is paid and ready for processing.`,
          link: `/admin/orders/${order.id}`,
        },
        tx,
      );
      return {
        outcome: "paid",
        orderId: order.id,
        email: {
          to: order.user.email,
          subject: `Payment received for order ${order.orderNumber}`,
          text: `Hi ${order.user.name},\n\nWe received ${idr(order.grandTotal)} for order ${order.orderNumber}. Track its progress at ${process.env.NEXT_PUBLIC_SITE_URL ?? ""}${orderLink}\n\nThank you,\nVoltora`,
        },
      };
    }

    if (input.status === "FAILED" || input.status === "EXPIRED") {
      if (freshPayment.status === "PAID" || freshPayment.status === "REFUNDED" || freshPayment.status === "PARTIAL_REFUNDED") {
        return { outcome: "already_paid", orderId: order.id };
      }
      if (freshPayment.status !== "PENDING") return { outcome: "no_change", orderId: order.id };
      const nextStatus: PaymentStatus = input.status === "EXPIRED" ? "EXPIRED" : "FAILED";
      await tx.payment.update({
        where: { id: freshPayment.id },
        data: {
          status: nextStatus,
          transactionId: input.transactionId ?? freshPayment.transactionId,
          paymentType: input.paymentType ?? freshPayment.paymentType,
          rawResponse: raw,
        },
      });
      if (order.status === "PENDING_PAYMENT") {
        await releaseReservationTx(tx, order, `Payment ${nextStatus.toLowerCase()} for ${order.orderNumber}`);
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: "CANCELLED",
            cancelledAt: now,
            cancelReason: nextStatus === "EXPIRED" ? "Payment expired" : "Payment failed",
            stockReleasedAt: now,
          },
        });
        await notifyUser(tx, order.userId, {
          type: "PAYMENT",
          title: "Order cancelled",
          message: `Order ${order.orderNumber} was cancelled because the payment ${nextStatus.toLowerCase()}. Reserved stock was released. You can place a new order at any time.`,
          link: orderLink,
        });
        return {
          outcome: nextStatus === "EXPIRED" ? "expired" : "failed",
          orderId: order.id,
          email: {
            to: order.user.email,
            subject: `Order ${order.orderNumber} was cancelled`,
            text: `Hi ${order.user.name},\n\nOrder ${order.orderNumber} was cancelled because the payment ${nextStatus.toLowerCase()}. No money was captured by Voltora for this order.\n\nVoltora`,
          },
        };
      }
      return { outcome: nextStatus.toLowerCase(), orderId: order.id };
    }

    if (input.status === "REFUNDED" || input.status === "PARTIAL_REFUNDED") {
      if (freshPayment.status !== "PAID" && freshPayment.status !== "PARTIAL_REFUNDED") {
        return { outcome: "no_change", orderId: order.id };
      }
      await tx.payment.update({
        where: { id: freshPayment.id },
        data: {
          status: input.status,
          refundedAt: now,
          refundAmount: input.status === "PARTIAL_REFUNDED" ? freshPayment.refundAmount : freshPayment.amount,
          transactionId: input.transactionId ?? freshPayment.transactionId,
          rawResponse: raw,
        },
      });
      if (order.status !== "REFUNDED" && order.status !== "CANCELLED") {
        await tx.order.update({ where: { id: order.id }, data: { status: "REFUNDED" } });
      }
      await tx.auditLog.create({
        data: {
          actorEmail: order.user.email,
          action: "PAYMENT_REFUNDED",
          entityType: "Order",
          entityId: order.id,
          summary: `Payment refunded for ${order.orderNumber} (${input.source})`,
        },
      });
      await notifyUser(tx, order.userId, {
        type: "PAYMENT",
        title: "Refund processed",
        message: `The refund for order ${order.orderNumber} has been processed.`,
        link: orderLink,
      });
      return {
        outcome: "refunded",
        orderId: order.id,
        email: {
          to: order.user.email,
          subject: `Refund processed for order ${order.orderNumber}`,
          text: `Hi ${order.user.name},\n\nWe processed the refund for order ${order.orderNumber}. Depending on your bank or wallet, funds arrive within 1 to 14 business days.\n\nVoltora`,
        },
      };
    }

    return { outcome: "no_change", orderId: order.id };
  });

  if (result.email) void sendEmail(result.email);
  return { outcome: result.outcome, orderId: result.orderId };
}

// ---------------------------------------------------------------------------
// Payment expiry (scheduled job + lazy check)
// ---------------------------------------------------------------------------

const EXPIRY_GRACE_MS = 15 * 60 * 1000;

export async function expirePendingOrders(): Promise<{ due: number; processed: number }> {
  const provider = resolvePaymentProvider();
  const due = await prisma.order.findMany({
    where: { status: "PENDING_PAYMENT", expiresAt: { lt: new Date() } },
    select: {
      id: true,
      orderNumber: true,
      expiresAt: true,
      payment: { select: { provider: true, providerOrderId: true } },
    },
    take: 200,
    orderBy: { expiresAt: "asc" },
  });

  let processed = 0;
  for (const order of due) {
    try {
      const payment = order.payment;
      if (provider === "midtrans" && payment?.provider === "MIDTRANS" && payment.providerOrderId) {
        let status = null;
        try {
          status = await fetchMidtransStatus(payment.providerOrderId);
        } catch (error) {
          console.error("[expire] status check failed", order.orderNumber, error);
          continue;
        }
        if (status) {
          const normalized = normalizeMidtransStatus(status.transaction_status, status.fraud_status);
          if (normalized === "PAID") {
            await applyPaymentResult({
              providerOrderId: payment.providerOrderId,
              status: "PAID",
              transactionId: status.transaction_id ?? null,
              paymentType: status.payment_type ?? null,
              raw: status,
              source: "cron",
            });
            processed += 1;
            continue;
          }
          if (normalized === "PENDING" && Date.now() < order.expiresAt.getTime() + EXPIRY_GRACE_MS) {
            continue; // gateway still reports pending; give its expiry webhook a grace window
          }
        }
      }
      const result = await applyPaymentResult({ orderId: order.id, status: "EXPIRED", source: "cron" });
      if (result.outcome === "expired") processed += 1;
    } catch (error) {
      console.error("[expire] failed for order", order.orderNumber, error);
    }
  }
  return { due: due.length, processed };
}
