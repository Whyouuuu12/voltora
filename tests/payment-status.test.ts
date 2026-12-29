import { describe, expect, it } from "vitest";
import { amountsMatch, isTerminalPaymentStatus, normalizeMidtransStatus } from "@/lib/payment-status";

describe("normalizeMidtransStatus", () => {
  it("maps settlement and successful capture to PAID", () => {
    expect(normalizeMidtransStatus("settlement")).toBe("PAID");
    expect(normalizeMidtransStatus("capture", "accept")).toBe("PAID");
    expect(normalizeMidtransStatus("capture", null)).toBe("PAID");
  });

  it("keeps challenged card captures pending", () => {
    expect(normalizeMidtransStatus("capture", "challenge")).toBe("PENDING");
  });

  it("maps pending, failure and expiry states", () => {
    expect(normalizeMidtransStatus("pending")).toBe("PENDING");
    expect(normalizeMidtransStatus("deny")).toBe("FAILED");
    expect(normalizeMidtransStatus("failure")).toBe("FAILED");
    expect(normalizeMidtransStatus("cancel")).toBe("EXPIRED");
    expect(normalizeMidtransStatus("expire")).toBe("EXPIRED");
  });

  it("maps refunds and chargebacks", () => {
    expect(normalizeMidtransStatus("refund")).toBe("REFUNDED");
    expect(normalizeMidtransStatus("partial_refund")).toBe("PARTIAL_REFUNDED");
    expect(normalizeMidtransStatus("chargeback")).toBe("REFUNDED");
    expect(normalizeMidtransStatus("partial_chargeback")).toBe("REFUNDED");
  });

  it("is case-insensitive and ignores unknown values", () => {
    expect(normalizeMidtransStatus("SETTLEMENT")).toBe("PAID");
    expect(normalizeMidtransStatus("capture", "DENY")).toBe("PAID");
    expect(normalizeMidtransStatus("something_new")).toBeNull();
    expect(normalizeMidtransStatus(null)).toBeNull();
  });
});

describe("amountsMatch", () => {
  it("accepts Midtrans decimal strings that equal the expected whole rupiah amount", () => {
    expect(amountsMatch("150000.00", 150_000)).toBe(true);
    expect(amountsMatch(150_000, 150_000)).toBe(true);
  });

  it("rejects mismatched, fractional or missing amounts", () => {
    expect(amountsMatch("150001.00", 150_000)).toBe(false);
    expect(amountsMatch("150000.50", 150_000)).toBe(false);
    expect(amountsMatch("abc", 150_000)).toBe(false);
    expect(amountsMatch(null, 0)).toBe(false);
    expect(amountsMatch(undefined, 0)).toBe(false);
  });
});

describe("isTerminalPaymentStatus", () => {
  it("treats paid, refunded, failed and expired as terminal but not pending", () => {
    expect(isTerminalPaymentStatus("PENDING")).toBe(false);
    expect(isTerminalPaymentStatus("PAID")).toBe(true);
    expect(isTerminalPaymentStatus("REFUNDED")).toBe(true);
    expect(isTerminalPaymentStatus("PARTIAL_REFUNDED")).toBe(true);
    expect(isTerminalPaymentStatus("FAILED")).toBe(true);
    expect(isTerminalPaymentStatus("EXPIRED")).toBe(true);
  });
});
