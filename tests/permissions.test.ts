import { describe, expect, it } from "vitest";
import { PERMISSIONS, PERMISSION_DEFINITIONS, ROLE_PERMISSIONS, hasAnyPermission, hasPermission, permissionsForRoles } from "@/lib/permissions";

describe("role permissions", () => {
  it("grants super admin every permission definition", () => {
    expect(ROLE_PERMISSIONS.SUPER_ADMIN).toHaveLength(PERMISSION_DEFINITIONS.length);
    expect(hasPermission(ROLE_PERMISSIONS.SUPER_ADMIN, PERMISSIONS.USERS_MANAGE)).toBe(true);
  });

  it("withholds settings and staff management from admin", () => {
    expect(hasPermission(ROLE_PERMISSIONS.ADMIN, PERMISSIONS.SETTINGS_VIEW)).toBe(true);
    expect(hasPermission(ROLE_PERMISSIONS.ADMIN, PERMISSIONS.SETTINGS_MANAGE)).toBe(false);
    expect(hasPermission(ROLE_PERMISSIONS.ADMIN, PERMISSIONS.USERS_MANAGE)).toBe(false);
    expect(hasPermission(ROLE_PERMISSIONS.ADMIN, PERMISSIONS.ORDERS_REFUND)).toBe(true);
  });

  it("limits warehouse staff to fulfillment duties", () => {
    expect(hasPermission(ROLE_PERMISSIONS.WAREHOUSE_STAFF, PERMISSIONS.INVENTORY_MANAGE)).toBe(true);
    expect(hasPermission(ROLE_PERMISSIONS.WAREHOUSE_STAFF, PERMISSIONS.ORDERS_SHIP)).toBe(true);
    expect(hasPermission(ROLE_PERMISSIONS.WAREHOUSE_STAFF, PERMISSIONS.ORDERS_REFUND)).toBe(false);
    expect(hasPermission(ROLE_PERMISSIONS.WAREHOUSE_STAFF, PERMISSIONS.CUSTOMERS_VIEW)).toBe(false);
  });

  it("limits customer service to support duties", () => {
    expect(hasPermission(ROLE_PERMISSIONS.CUSTOMER_SERVICE, PERMISSIONS.ORDERS_CANCEL)).toBe(true);
    expect(hasPermission(ROLE_PERMISSIONS.CUSTOMER_SERVICE, PERMISSIONS.REVIEWS_MODERATE)).toBe(true);
    expect(hasPermission(ROLE_PERMISSIONS.CUSTOMER_SERVICE, PERMISSIONS.ORDERS_SHIP)).toBe(false);
    expect(hasPermission(ROLE_PERMISSIONS.CUSTOMER_SERVICE, PERMISSIONS.INVENTORY_VIEW)).toBe(false);
  });

  it("gives customers no staff permissions", () => {
    expect(ROLE_PERMISSIONS.CUSTOMER).toEqual([]);
    expect(permissionsForRoles(["CUSTOMER", "UNKNOWN_ROLE"])).toEqual([]);
  });

  it("unions permissions from multiple roles without duplicates", () => {
    const merged = permissionsForRoles(["WAREHOUSE_STAFF", "CUSTOMER_SERVICE", "WAREHOUSE_STAFF"]);
    expect(new Set(merged).size).toBe(merged.length);
    expect(merged).toContain("orders.ship");
    expect(merged).toContain("reviews.moderate");
  });

  it("checks any-of permission lists", () => {
    expect(hasAnyPermission(["orders.view"], [PERMISSIONS.ORDERS_CANCEL, PERMISSIONS.ORDERS_VIEW])).toBe(true);
    expect(hasAnyPermission(["orders.view"], [PERMISSIONS.ORDERS_REFUND, PERMISSIONS.USERS_MANAGE])).toBe(false);
  });
});
