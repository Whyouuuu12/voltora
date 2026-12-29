import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { applyPaymentResult } from "@/lib/order-service";
import { fetchMidtransStatus, resolvePaymentProvider, verifyMidtransSignature } from "@/lib/midtrans";
import { amountsMatch, normalizeMidtransStatus } from "@/lib/payment-status";
import { sha256Hex } from "@/lib/crypto";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

interface MidtransNotification {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
  transaction_status?: string;
  fraud_status?: string;
  transaction_id?: string;
  payment_type?: string;
}

/**
 * Midtrans HTTP notification handler.
 * Security: SHA512 signature check, dedupe by event key, then re-fetch the
 * transaction status from Midtrans and compare amounts before changing anything.
 */
export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const limit = rateLimit(`webhook:${ip}`, RATE_LIMITS.WEBHOOK.limit, RATE_LIMITS.WEBHOOK.windowMs);
  if (!limit.success) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  if (resolvePaymentProvider() !== "midtrans" || !process.env.MIDTRANS_SERVER_KEY) {
    return NextResponse.json({ error: "gateway_not_configured" }, { status: 503 });
  }

  let body: MidtransNotification;
  try {
    body = (await request.json()) as MidtransNotification;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const orderId = body.order_id;
  const statusCode = body.status_code;
  const grossAmount = body.gross_amount;
  const signatureKey = body.signature_key;
  const transactionStatus = body.transaction_status ?? "";
  if (!orderId || !statusCode || !grossAmount || !signatureKey || !transactionStatus) {
    return NextResponse.json({ error: "missing_fields" }, { status: 400 });
  }

  const eventKey = sha256Hex(`${orderId}:${body.transaction_id ?? ""}:${transactionStatus}:${statusCode}:${body.fraud_status ?? ""}`);
  const signatureValid = verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey });

  const existingEvent = await prisma.webhookEvent.findUnique({ where: { eventKey }, select: { id: true, processed: true, result: true } });
  if (existingEvent?.processed) {
    return NextResponse.json({ received: true, duplicate: true, result: existingEvent.result });
  }

  let eventId = existingEvent?.id;
  if (!eventId) {
    try {
      const created = await prisma.webhookEvent.create({
        data: {
          provider: "MIDTRANS",
          eventKey,
          orderNumber: orderId,
          transactionStatus,
          statusCode,
          grossAmount,
          signatureValid,
          payload: body as object,
        },
        select: { id: true },
      });
      eventId = created.id;
    } catch {
      // Unique race: another worker inserted the same event key first.
      const raced = await prisma.webhookEvent.findUnique({ where: { eventKey }, select: { id: true, processed: true, result: true } });
      if (raced?.processed) return NextResponse.json({ received: true, duplicate: true, result: raced.result });
      eventId = raced?.id;
    }
  }

  if (!signatureValid) {
    if (eventId) {
      await prisma.webhookEvent.update({ where: { id: eventId }, data: { signatureValid: false, processed: true, result: "invalid_signature", processedAt: new Date() } });
    }
    await writeAudit({ actor: null, action: "WEBHOOK_INVALID_SIGNATURE", entityType: "Payment", entityId: orderId, summary: `Rejected Midtrans notification for ${orderId}` });
    return NextResponse.json({ error: "invalid_signature" }, { status: 403 });
  }

  const finish = async (result: string, processed = true) => {
    if (eventId) await prisma.webhookEvent.update({ where: { id: eventId }, data: { processed, result, processedAt: processed ? new Date() : null } });
    return NextResponse.json({ received: true, result });
  };

  const payment = await prisma.payment.findUnique({ where: { providerOrderId: orderId }, select: { id: true, amount: true } });
  if (!payment) return finish("order_not_found");

  // Re-read the authoritative status from Midtrans instead of trusting the webhook body.
  let status;
  try {
    status = await fetchMidtransStatus(orderId);
  } catch (error) {
    console.error("[webhook] status check failed", orderId, error);
    return finish("status_unavailable", false);
  }
  if (!status) return finish("transaction_not_found");
  if (status.order_id !== orderId) return finish("order_id_mismatch");
  if (!amountsMatch(status.gross_amount, payment.amount)) {
    await writeAudit({ actor: null, action: "WEBHOOK_AMOUNT_MISMATCH", entityType: "Payment", entityId: payment.id, summary: `Amount mismatch for ${orderId}: gateway ${status.gross_amount}, expected ${payment.amount}` });
    return finish("amount_mismatch");
  }

  const normalized = normalizeMidtransStatus(status.transaction_status, status.fraud_status);
  if (!normalized) return finish("ignored_status");

  try {
    const outcome = await applyPaymentResult({
      providerOrderId: orderId,
      status: normalized,
      transactionId: status.transaction_id ?? body.transaction_id ?? null,
      paymentType: status.payment_type ?? body.payment_type ?? null,
      raw: status,
      source: "webhook",
    });
    return finish(outcome.outcome);
  } catch (error) {
    console.error("[webhook] apply failed", orderId, error);
    return finish("apply_failed", false);
  }
}
