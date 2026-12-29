import { describe, expect, it } from "vitest";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/types";
import { OrderTransitionError, assertTransition, canTransition, permissionsForTransition, staffTransitionsFor } from "@/lib/order-status";

describe("order status machine", () => {
  it("only confirms payment or cancels an unpaid order", () => {
    expect(canTransition("PENDING_PAYMENT", "PAID")).toBe(true);
    expect(canTransition("PENDING_PAYMENT", "CANCELLED")).toBe(true);
    expect(canTransition("PENDING_PAYMENT", "PROCESSING")).toBe(false);
  });

  it("never lets a paid order be cancelled without a refund", () => {
    expect(canTransition("PAID", "CANCELLED")).toBe(false);
    expect(canTransition("PACKED", "CANCELLED")).toBe(false);
    expect(canTransition("SHIPPED", "CANCELLED")).toBe(false);
  });

  it("follows the fulfillment path in order", () => {
    expect(canTransition("PAID", "PROCESSING")).toBe(true);
    expect(canTransition("PROCESSING", "PACKED")).toBe(true);
    expect(canTransition("PACKED", "SHIPPED")).toBe(true);
    expect(canTransition("SHIPPED", "DELIVERED")).toBe(true);
    expect(canTransition("DELIVERED", "COMPLETED")).toBe(true);
    expect(canTransition("PAID", "SHIPPED")).toBe(false);
  });

  it("keeps cancelled and refunded orders terminal", () => {
    for (const target of ORDER_STATUSES) {
      expect(canTransition("CANCELLED", target as OrderStatus)).toBe(false);
      expect(canTransition("REFUNDED", target as OrderStatus)).toBe(false);
    }
  });

  it("allows refunds from every paid state", () => {
    for (const from of ["PAID", "PROCESSING", "PACKED", "SHIPPED", "DELIVERED", "COMPLETED"] as OrderStatus[]) {
      expect(canTransition(from, "REFUNDED")).toBe(true);
      expect(permissionsForTransition(from, "REFUNDED")).toEqual(["orders.refund"]);
    }
  });

  it("assertTransition throws a typed error", () => {
    expect(() => assertTransition("PAID", "CANCELLED")).toThrow(OrderTransitionError);
    expect(() => assertTransition("PAID", "PROCESSING")).not.toThrow();
  });

  it("exposes only staff transitions the caller has permission for", () => {
    expect(staffTransitionsFor("PAID", ["orders.pack"]).sort()).toEqual(["PROCESSING"]);
    expect(staffTransitionsFor("PAID", ["orders.pack", "orders.refund"]).sort()).toEqual(["PROCESSING", "REFUNDED"]);
    expect(staffTransitionsFor("PAID", ["orders.view"])).toEqual([]);
    expect(staffTransitionsFor("PENDING_PAYMENT", ["orders.cancel", "orders.manage"])).toEqual(["CANCELLED"]);
    expect(staffTransitionsFor("PACKED", ["orders.ship"])).toEqual(["SHIPPED"]);
  });
});
