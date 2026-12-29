import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { midtransSignature, verifyMidtransSignature } from "@/lib/midtrans";

const ORIGINAL_KEY = process.env.MIDTRANS_SERVER_KEY;

afterEach(() => {
  if (ORIGINAL_KEY === undefined) delete process.env.MIDTRANS_SERVER_KEY;
  else process.env.MIDTRANS_SERVER_KEY = ORIGINAL_KEY;
});

describe("Midtrans notification signatures", () => {
  it("hashes order_id + status_code + gross_amount + server key with SHA-512", () => {
    process.env.MIDTRANS_SERVER_KEY = "SB-Mid-server-TESTKEY";
    const expected = createHash("sha512").update("VLT-20260615-ABC123200150000.00SB-Mid-server-TESTKEY").digest("hex");
    expect(midtransSignature("VLT-20260615-ABC123", "200", "150000.00")).toBe(expected);
  });

  it("verifies a correct signature", () => {
    process.env.MIDTRANS_SERVER_KEY = "SB-Mid-server-TESTKEY";
    const signatureKey = midtransSignature("order-1", "200", "50000.00");
    expect(verifyMidtransSignature({ orderId: "order-1", statusCode: "200", grossAmount: "50000.00", signatureKey })).toBe(true);
  });

  it("rejects tampered payloads, empty signatures and wrong-length signatures", () => {
    process.env.MIDTRANS_SERVER_KEY = "SB-Mid-server-TESTKEY";
    const signatureKey = midtransSignature("order-1", "200", "50000.00");
    expect(verifyMidtransSignature({ orderId: "order-1", statusCode: "200", grossAmount: "50001.00", signatureKey })).toBe(false);
    expect(verifyMidtransSignature({ orderId: "order-2", statusCode: "200", grossAmount: "50000.00", signatureKey })).toBe(false);
    expect(verifyMidtransSignature({ orderId: "order-1", statusCode: "200", grossAmount: "50000.00", signatureKey: "" })).toBe(false);
    expect(verifyMidtransSignature({ orderId: "order-1", statusCode: "200", grossAmount: "50000.00", signatureKey: signatureKey.slice(0, -2) })).toBe(false);
  });

  it("refuses to compute signatures without a configured server key", () => {
    delete process.env.MIDTRANS_SERVER_KEY;
    expect(() => midtransSignature("order-1", "200", "50000.00")).toThrow(/MIDTRANS_SERVER_KEY/);
  });
});
