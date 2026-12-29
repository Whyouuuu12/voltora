import { createHash, createHmac } from "node:crypto";
import { siteUrl } from "./security";

export type ActivePaymentProvider = "midtrans" | "mock";
export type ResolvedProvider = ActivePaymentProvider | "unconfigured";

/**
 * Payment provider resolution. Mock mode exists only for local development and
 * is refused in production. From the browser a user cannot influence this.
 */
export function resolvePaymentProvider(): ResolvedProvider {
  const configured = (process.env.PAYMENT_PROVIDER ?? "").trim().toLowerCase();
  const isProd = process.env.NODE_ENV === "production";
  const hasKeys = Boolean(process.env.MIDTRANS_SERVER_KEY && process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY);
  if (configured === "mock") return isProd ? "unconfigured" : "mock";
  if (configured === "midtrans") return hasKeys ? "midtrans" : "unconfigured";
  if (hasKeys) return "midtrans";
  return isProd ? "unconfigured" : "mock";
}

export function isMockPayments(): boolean {
  return resolvePaymentProvider() === "mock";
}

export function midtransClientKey(): string {
  return process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY ?? "";
}

export function midtransIsProduction(): boolean {
  return process.env.MIDTRANS_IS_PRODUCTION === "true";
}

function midtransConfig() {
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (!serverKey) throw new Error("MIDTRANS_SERVER_KEY is not configured");
  const isProd = midtransIsProduction();
  return {
    serverKey,
    snapBase: isProd ? "https://app.midtrans.com" : "https://app.sandbox.midtrans.com",
    apiBase: isProd ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com",
  };
}

function authHeader(serverKey: string): string {
  return `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
}

export interface SnapItem {
  id: string;
  price: number;
  quantity: number;
  name: string;
}

export interface CreateSnapInput {
  providerOrderId: string;
  amount: number;
  items: SnapItem[];
  customer: { firstName: string; lastName?: string; email: string; phone?: string };
  enabledPayments?: string[];
  expiryMinutes: number;
  finishUrl: string;
}

export async function createSnapTransaction(input: CreateSnapInput): Promise<{ token: string; redirectUrl: string }> {
  const { serverKey, snapBase } = midtransConfig();
  const body: Record<string, unknown> = {
    transaction_details: { order_id: input.providerOrderId, gross_amount: input.amount },
    item_details: input.items.map((item) => ({
      id: item.id.slice(0, 50),
      price: item.price,
      quantity: item.quantity,
      name: item.name.slice(0, 50),
    })),
    customer_details: {
      first_name: input.customer.firstName.slice(0, 50),
      last_name: input.customer.lastName?.slice(0, 50),
      email: input.customer.email,
      phone: input.customer.phone,
    },
    expiry: { unit: "minutes", duration: input.expiryMinutes },
    credit_card: { secure: true },
    callbacks: { finish: input.finishUrl, error: `${siteUrl()}/account/orders` },
  };
  if (input.enabledPayments && input.enabledPayments.length > 0) body.enabled_payments = input.enabledPayments;

  const response = await fetch(`${snapBase}/snap/v2/transactions`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: authHeader(serverKey),
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await response.json().catch(() => null)) as
    | { token?: string; redirect_url?: string; error_messages?: string[] }
    | null;
  if (!response.ok || !data?.token || !data.redirect_url) {
    throw new Error(`Midtrans Snap error (${response.status}): ${JSON.stringify(data?.error_messages ?? data)}`);
  }
  return { token: data.token, redirectUrl: data.redirect_url };
}

export interface MidtransStatus {
  status_code: string;
  status_message?: string;
  transaction_id?: string;
  order_id: string;
  gross_amount: string;
  payment_type?: string;
  transaction_status: string;
  fraud_status?: string;
  transaction_time?: string;
  currency?: string;
}

export async function fetchMidtransStatus(providerOrderId: string): Promise<MidtransStatus | null> {
  const { serverKey, apiBase } = midtransConfig();
  const response = await fetch(`${apiBase}/v2/${encodeURIComponent(providerOrderId)}/status`, {
    headers: { Accept: "application/json", Authorization: authHeader(serverKey) },
    cache: "no-store",
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Midtrans status error (${response.status})`);
  return (await response.json()) as MidtransStatus;
}

/** Midtrans notification signature: SHA512(order_id + status_code + gross_amount + server_key). */
export function midtransSignature(orderId: string, statusCode: string, grossAmount: string): string {
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (!serverKey) throw new Error("MIDTRANS_SERVER_KEY is not configured");
  return createHash("sha512").update(`${orderId}${statusCode}${grossAmount}${serverKey}`).digest("hex");
}

export function verifyMidtransSignature(input: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
}): boolean {
  if (!input.signatureKey) return false;
  const expected = midtransSignature(input.orderId, input.statusCode, input.grossAmount);
  if (expected.length !== input.signatureKey.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ input.signatureKey.charCodeAt(i);
  return mismatch === 0;
}

export async function refundMidtransTransaction(input: {
  providerOrderId: string;
  amount: number;
  reason: string;
}): Promise<{ refundKey: string }> {
  const { serverKey, apiBase } = midtransConfig();
  const refundKey = `refund-${createHmac("sha256", serverKey).update(`${input.providerOrderId}:${Date.now()}`).digest("hex").slice(0, 24)}`;
  const response = await fetch(`${apiBase}/v2/${encodeURIComponent(input.providerOrderId)}/refund`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: authHeader(serverKey) },
    body: JSON.stringify({ refund_key: refundKey, amount: input.amount, reason: input.reason.slice(0, 200) }),
    cache: "no-store",
  });
  const data = (await response.json().catch(() => null)) as { status_code?: string; status_message?: string } | null;
  if (!response.ok || (data?.status_code && data.status_code !== "200")) {
    throw new Error(`Midtrans refund error (${response.status}): ${data?.status_message ?? "unknown"}`);
  }
  return { refundKey };
}
