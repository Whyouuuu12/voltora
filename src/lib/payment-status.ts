import type { PaymentStatus } from "./types";

export type NormalizedPaymentStatus = PaymentStatus;

/**
 * Maps Midtrans transaction_status + fraud_status onto our payment states.
 * Unknown values return null so callers can ignore them safely.
 */
export function normalizeMidtransStatus(
  transactionStatus: string | null | undefined,
  fraudStatus?: string | null,
): NormalizedPaymentStatus | null {
  switch ((transactionStatus ?? "").toLowerCase()) {
    case "settlement":
      return "PAID";
    case "capture":
      // Credit card challenge means the bank has not approved yet; wait for settlement.
      return (fraudStatus ?? "").toLowerCase() === "challenge" ? "PENDING" : "PAID";
    case "pending":
      return "PENDING";
    case "deny":
    case "failure":
      return "FAILED";
    case "cancel":
    case "expire":
      return "EXPIRED";
    case "refund":
      return "REFUNDED";
    case "partial_refund":
      return "PARTIAL_REFUNDED";
    case "chargeback":
    case "partial_chargeback":
      return "REFUNDED";
    default:
      return null;
  }
}

export function isTerminalPaymentStatus(status: PaymentStatus): boolean {
  return status === "PAID" || status === "REFUNDED" || status === "PARTIAL_REFUNDED" || status === "FAILED" || status === "EXPIRED";
}

/** Gross amount comes from Midtrans as a decimal string like "150000.00". */
export function amountsMatch(grossAmount: string | number | null | undefined, expected: number): boolean {
  if (grossAmount === null || grossAmount === undefined) return false;
  const parsed = Number(grossAmount);
  return Number.isFinite(parsed) && Math.round(parsed) === expected;
}
