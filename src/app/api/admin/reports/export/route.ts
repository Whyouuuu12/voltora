import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { REVENUE_ORDER_STATUSES, addDays, dayKey, parseJakartaDate } from "@/lib/reporting";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = value instanceof Date ? value.toISOString() : String(value);
  // Neutralise spreadsheet formula injection from user-controlled text.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function toCsv(header: string[], rows: unknown[][]): string {
  const lines = [header.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

function csvResponse(body: string, filename: string) {
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!user.isStaff || !user.twoFactorVerified) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!hasPermission(user.permissions, PERMISSIONS.REPORTS_VIEW)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const params = request.nextUrl.searchParams;
  const type = params.get("type") ?? "sales";
  if (type === "inventory" && !hasPermission(user.permissions, PERMISSIONS.INVENTORY_VIEW)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const today = new Date();
  const to = parseJakartaDate(params.get("to")) ?? parseJakartaDate(dayKey(today))!;
  let from = parseJakartaDate(params.get("from")) ?? addDays(to, -29);
  if (from > to) from = addDays(to, -29);
  if (to.getTime() - from.getTime() > 366 * 24 * 60 * 60 * 1000) from = addDays(to, -366);
  const toExclusive = addDays(to, 1);
  const rangeLabel = `${dayKey(from)}_to_${dayKey(to)}`;
  const revenueWhere = { status: { in: [...REVENUE_ORDER_STATUSES] }, paidAt: { gte: from, lt: toExclusive } };

  if (type === "sales") {
    const orders = await prisma.order.findMany({ where: revenueWhere, select: { paidAt: true, grandTotal: true } });
    const byDay = new Map<string, { orders: number; revenue: number }>();
    for (const order of orders) {
      if (!order.paidAt) continue;
      const key = dayKey(order.paidAt);
      const bucket = byDay.get(key) ?? { orders: 0, revenue: 0 };
      bucket.orders += 1;
      bucket.revenue += order.grandTotal;
      byDay.set(key, bucket);
    }
    const rows: unknown[][] = [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, bucket]) => [day, bucket.orders, bucket.revenue]);
    await writeAudit({ actor: user, action: "REPORT_EXPORTED", entityType: "Report", entityId: "sales", summary: `Exported sales CSV ${rangeLabel}` });
    return csvResponse(toCsv(["date_wib", "paid_orders", "revenue_idr"], rows), `voltora-sales-${rangeLabel}.csv`);
  }

  if (type === "products") {
    const items = await prisma.orderItem.groupBy({
      by: ["productId"],
      where: { order: revenueWhere },
      _sum: { quantity: true, lineTotal: true },
      orderBy: { _sum: { lineTotal: "desc" } },
    });
    const products = await prisma.product.findMany({
      where: { id: { in: items.map((i) => i.productId) } },
      select: { id: true, name: true, sku: true, purchasePrice: true, category: { select: { name: true } }, brand: { select: { name: true } } },
    });
    const map = new Map(products.map((p) => [p.id, p]));
    const rows = items.map((item) => {
      const product = map.get(item.productId);
      const quantity = item._sum.quantity ?? 0;
      const revenue = item._sum.lineTotal ?? 0;
      const cost = (product?.purchasePrice ?? 0) * quantity;
      return [product?.sku ?? "", product?.name ?? "", product?.category.name ?? "", product?.brand.name ?? "", quantity, revenue, cost, revenue - cost];
    });
    await writeAudit({ actor: user, action: "REPORT_EXPORTED", entityType: "Report", entityId: "products", summary: `Exported product sales CSV ${rangeLabel}` });
    return csvResponse(
      toCsv(["sku", "product", "category", "brand", "units_sold", "revenue_idr", "cost_idr", "gross_margin_idr"], rows),
      `voltora-products-${rangeLabel}.csv`,
    );
  }

  if (type === "customers") {
    const groups = await prisma.order.groupBy({
      by: ["userId"],
      where: revenueWhere,
      _sum: { grandTotal: true },
      _count: { _all: true },
      orderBy: { _sum: { grandTotal: "desc" } },
    });
    const users = await prisma.user.findMany({
      where: { id: { in: groups.map((g) => g.userId) } },
      select: { id: true, name: true, email: true, phone: true },
    });
    const map = new Map(users.map((u) => [u.id, u]));
    const rows = groups.map((g) => {
      const customer = map.get(g.userId);
      return [customer?.name ?? "", customer?.email ?? "", customer?.phone ?? "", g._count._all, g._sum.grandTotal ?? 0];
    });
    await writeAudit({ actor: user, action: "REPORT_EXPORTED", entityType: "Report", entityId: "customers", summary: `Exported customer report CSV ${rangeLabel}` });
    return csvResponse(
      toCsv(["customer", "email", "phone", "paid_orders", "total_spend_idr"], rows),
      `voltora-customers-${rangeLabel}.csv`,
    );
  }

  if (type === "inventory") {
    const products = await prisma.product.findMany({
      where: { deletedAt: null },
      orderBy: { name: "asc" },
      select: {
        name: true,
        sku: true,
        status: true,
        price: true,
        discountPrice: true,
        purchasePrice: true,
        inventory: { select: { quantity: true, reserved: true, minStock: true } },
        category: { select: { name: true } },
      },
    });
    const rows = products.map((p) => {
      const quantity = p.inventory?.quantity ?? 0;
      const reserved = p.inventory?.reserved ?? 0;
      const retail = p.discountPrice ?? p.price;
      return [
        p.sku,
        p.name,
        p.category.name,
        p.status,
        quantity,
        reserved,
        quantity - reserved,
        p.inventory?.minStock ?? 5,
        p.purchasePrice,
        retail,
        quantity * p.purchasePrice,
        quantity * retail,
      ];
    });
    await writeAudit({ actor: user, action: "REPORT_EXPORTED", entityType: "Report", entityId: "inventory", summary: `Exported inventory CSV (${products.length} products)` });
    return csvResponse(
      toCsv(
        ["sku", "product", "category", "status", "on_hand", "reserved", "available", "min_stock", "purchase_price_idr", "retail_price_idr", "stock_cost_value_idr", "stock_retail_value_idr"],
        rows,
      ),
      `voltora-inventory-${dayKey(today)}.csv`,
    );
  }

  if (type === "orders") {
    const orders = await prisma.order.findMany({
      where: { placedAt: { gte: from, lt: toExclusive } },
      orderBy: { placedAt: "desc" },
      take: 5000,
      select: {
        orderNumber: true,
        placedAt: true,
        paidAt: true,
        status: true,
        subtotal: true,
        discountTotal: true,
        shippingCost: true,
        taxTotal: true,
        grandTotal: true,
        couponCode: true,
        shippingMethodName: true,
        user: { select: { name: true, email: true } },
        payment: { select: { status: true, paymentType: true } },
      },
    });
    const rows = orders.map((o) => [
      o.orderNumber,
      o.placedAt,
      o.paidAt,
      o.status,
      o.payment?.status ?? "",
      o.payment?.paymentType ?? "",
      o.user.name,
      o.user.email,
      o.subtotal,
      o.discountTotal,
      o.shippingCost,
      o.taxTotal,
      o.grandTotal,
      o.couponCode ?? "",
      o.shippingMethodName,
    ]);
    await writeAudit({ actor: user, action: "REPORT_EXPORTED", entityType: "Report", entityId: "orders", summary: `Exported orders CSV ${rangeLabel} (${orders.length} orders)` });
    return csvResponse(
      toCsv(
        ["order_number", "placed_at", "paid_at", "order_status", "payment_status", "payment_type", "customer", "email", "subtotal_idr", "discount_idr", "shipping_idr", "tax_idr", "grand_total_idr", "coupon", "shipping_method"],
        rows,
      ),
      `voltora-orders-${rangeLabel}.csv`,
    );
  }

  return NextResponse.json({ error: "unknown_report_type" }, { status: 400 });
}
