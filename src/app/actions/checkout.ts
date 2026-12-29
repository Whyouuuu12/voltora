"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { applyPaymentResult, initializePayment, placeOrder } from "@/lib/order-service";
import { resolvePaymentProvider } from "@/lib/midtrans";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { DomainError, toFailure } from "@/lib/action-utils";
import type { ActionResult } from "@/lib/types";
import type { PaymentChannelGroup } from "@/lib/types";

const checkoutSchema = z.object({
  addressId: z.string().uuid("Select a shipping address"),
  shippingMethodCode: z.string().min(2).max(30),
  paymentChannel: z.enum(["ALL", "VA", "EWALLET", "QRIS"]),
  notes: z.string().trim().max(500).optional(),
});

export interface PlaceOrderResult {
  orderId: string;
  orderNumber: string;
  redirectUrl: string;
}

export async function placeOrderAction(input: {
  addressId: string;
  shippingMethodCode: string;
  paymentChannel: PaymentChannelGroup;
  notes?: string;
}): Promise<ActionResult<PlaceOrderResult>> {
  try {
    const user = await getSessionUser();
    if (!user) throw new DomainError("Please sign in to place your order.");
    const limit = rateLimit(`checkout:${user.id}`, RATE_LIMITS.CHECKOUT.limit, RATE_LIMITS.CHECKOUT.windowMs);
    if (!limit.success) throw new DomainError("You are placing orders very quickly. Please wait a moment and try again.");
    const data = checkoutSchema.parse(input);
    const order = await placeOrder({
      userId: user.id,
      userEmail: user.email,
      addressId: data.addressId,
      shippingMethodCode: data.shippingMethodCode,
      paymentChannel: data.paymentChannel,
      notes: data.notes || undefined,
    });
    const payment = await initializePayment(order.orderId, { userId: user.id });
    return { ok: true, data: { orderId: order.orderId, orderNumber: order.orderNumber, redirectUrl: payment.redirectUrl } };
  } catch (error) {
    return toFailure(error);
  }
}

export async function startPaymentAction(orderId: string): Promise<ActionResult<{ redirectUrl: string }>> {
  try {
    const user = await getSessionUser();
    if (!user) throw new DomainError("Please sign in to continue.");
    const id = z.string().uuid("Invalid order").parse(orderId);
    const result = await initializePayment(id, { userId: user.id, isStaff: user.isStaff && user.twoFactorVerified });
    return { ok: true, data: { redirectUrl: result.redirectUrl } };
  } catch (error) {
    return toFailure(error);
  }
}

export async function simulateMockPaymentAction(orderId: string, outcome: "paid" | "failed" | "expired"): Promise<ActionResult> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  try {
    const provider = resolvePaymentProvider();
    if (provider !== "mock") {
      throw new DomainError("The mock payment simulator is disabled. Use the configured payment gateway.");
    }
    const user = await getSessionUser();
    if (!user) throw new DomainError("Please sign in to continue.");
    const id = z.string().uuid("Invalid order").parse(orderId);
    const order = await prisma.order.findFirst({
      where: { id, userId: user.id },
      include: { payment: true },
    });
    if (!order || !order.payment || order.payment.provider !== "MOCK") throw new DomainError("Order not found");
    if (order.status !== "PENDING_PAYMENT") throw new DomainError("This order is no longer awaiting payment");
    if (outcome === "paid" && order.expiresAt.getTime() <= Date.now()) {
      await applyPaymentResult({ orderId: order.id, status: "EXPIRED", source: "mock" });
      throw new DomainError("The payment window for this order has closed. Place a new order to try again.");
    }
    const status = outcome === "paid" ? "PAID" : outcome === "failed" ? "FAILED" : "EXPIRED";
    const result = await applyPaymentResult({
      orderId: order.id,
      status,
      transactionId: outcome === "paid" ? `MOCK-${Date.now()}` : undefined,
      paymentType: "mock_simulator",
      source: "mock",
      raw: { simulated: true, outcome },
    });
    return { ok: true, message: `Simulated outcome recorded: ${result.outcome.replace(/_/g, " ")}` };
  } catch (error) {
    return toFailure(error);
  }
}
