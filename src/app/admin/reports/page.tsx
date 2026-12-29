import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { REVENUE_ORDER_STATUSES, addDays, dayKey, parseJakartaDate, shortDayLabel } from "@/lib/reporting";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/types";
import { buildQuery, formatDate, formatIDR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, Card, CardContent, CardHeader, CardTitle, PageHeader, Table, Td, Th } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { SalesTrendChart, StatusPieChart } from "@/components/admin/report-charts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reports" };

function dateInputValue(date: Date): string {
  return dayKey(date);
}

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireStaffPage(PERMISSIONS.REPORTS_VIEW);
  const canInventory = hasPermission(user.permissions, PERMISSIONS.INVENTORY_VIEW);
  const sp = await searchParams;
  const rawFrom = Array.isArray(sp.from) ? sp.from[0] : sp.from;
  const rawTo = Array.isArray(sp.to) ? sp.to[0] : sp.to;

  const today = new Date();
  const defaultTo = parseJakartaDate(dateInputValue(today))!;
  const defaultFrom = addDays(defaultTo, -29);
  let from = parseJakartaDate(rawFrom) ?? defaultFrom;
  let to = parseJakartaDate(rawTo) ?? defaultTo;
  let rangeWarning: string | null = null;
  if (from > to) {
    rangeWarning = "The start date was after the end date, so the dates were swapped.";
    [from, to] = [to, from];
  }
  const maxSpanDays = 366;
  if (to.getTime() - from.getTime() > maxSpanDays * 24 * 60 * 60 * 1000) {
    from = addDays(to, -maxSpanDays);
    rangeWarning = "Reports cover a maximum of 366 days. The start date was moved forward.";
  }
  const toExclusive = addDays(to, 1);
  const fromParam = dayKey(from);
  const toParam = dayKey(to);

  const revenueWhere = { status: { in: [...REVENUE_ORDER_STATUSES] }, paidAt: { gte: from, lt: toExclusive } };

  const [revenueAgg, placedCount, refundAgg, newCustomers, unitsAgg, statusGroups, reorderedOrders, paidOrdersCount, refundedCount] = await Promise.all([
    prisma.order.aggregate({ _sum: { grandTotal: true }, _count: { _all: true }, where: revenueWhere }),
    prisma.order.count({ where: { placedAt: { gte: from, lt: toExclusive } } }),
    prisma.payment.aggregate({ _sum: { refundAmount: true }, where: { refundedAt: { gte: from, lt: toExclusive }, refundAmount: { not: null } } }),
    prisma.user.count({ where: { createdAt: { gte: from, lt: toExclusive }, deletedAt: null, roles: { some: { role: { name: "CUSTOMER" } } } } }),
    prisma.orderItem.aggregate({ _sum: { quantity: true }, where: { order: revenueWhere } }),
    prisma.order.groupBy({ by: ["status"], _count: { _all: true }, where: { placedAt: { gte: from, lt: toExclusive } } }),
    prisma.order.findMany({ where: revenueWhere, select: { paidAt: true, grandTotal: true } }),
    prisma.order.count({ where: revenueWhere }),
    prisma.payment.count({ where: { refundedAt: { gte: from, lt: toExclusive } } }),
  ]);

  const [itemsByProduct, paymentMix, topCustomers, inventoryAgg, lowStockCount] = await Promise.all([
    prisma.orderItem.groupBy({
      by: ["productId"],
      where: { order: revenueWhere },
      _sum: { quantity: true, lineTotal: true },
      orderBy: { _sum: { lineTotal: "desc" } },
      take: 10,
    }),
    prisma.payment.groupBy({
      by: ["paymentType"],
      where: { paidAt: { gte: from, lt: toExclusive }, status: { in: ["PAID", "PARTIAL_REFUNDED", "REFUNDED"] } },
      _sum: { amount: true },
      _count: { _all: true },
      orderBy: { _sum: { amount: "desc" } },
    }),
    prisma.order.groupBy({
      by: ["userId"],
      where: revenueWhere,
      _sum: { grandTotal: true },
      _count: { _all: true },
      orderBy: { _sum: { grandTotal: "desc" } },
      take: 5,
    }),
    canInventory
      ? prisma.$queryRaw<{ on_hand: number; reserved: number; cost_value: string | number; retail_value: string | number }[]>`
          SELECT COALESCE(SUM(i."quantity"), 0)::int AS on_hand,
                 COALESCE(SUM(i."reserved"), 0)::int AS reserved,
                 COALESCE(SUM(i."quantity" * p."purchasePrice"), 0) AS cost_value,
                 COALESCE(SUM(i."quantity" * COALESCE(p."discountPrice", p."price")), 0) AS retail_value
          FROM "inventory" i JOIN "products" p ON p."id" = i."productId"
          WHERE p."deletedAt" IS NULL
        `
      : [],
    canInventory
      ? prisma.$queryRaw<{ count: number }[]>`
          SELECT COUNT(*)::int AS count FROM "inventory" i JOIN "products" p ON p."id" = i."productId"
          WHERE p."deletedAt" IS NULL AND (i."quantity" - i."reserved") <= i."minStock"
        `
      : [],
  ]);

  const productIds = itemsByProduct.map((row) => row.productId);
  const products = productIds.length
    ? await prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, sku: true, purchasePrice: true, category: { select: { name: true } } } })
    : [];
  const productMap = new Map(products.map((p) => [p.id, p]));
  const customerIds = topCustomers.map((row) => row.userId);
  const customerRows = customerIds.length
    ? await prisma.user.findMany({ where: { id: { in: customerIds } }, select: { id: true, name: true, email: true } })
    : [];
  const customerMap = new Map(customerRows.map((c) => [c.id, c]));

  const revenue = revenueAgg._sum.grandTotal ?? 0;
  const paidOrders = revenueAgg._count._all;
  const aov = paidOrders > 0 ? Math.round(revenue / paidOrders) : 0;
  const refunds = refundAgg._sum.refundAmount ?? 0;
  const unitsSold = unitsAgg._sum.quantity ?? 0;

  const trendMap = new Map<string, number>();
  for (const order of reorderedOrders) {
    if (!order.paidAt) continue;
    const key = dayKey(order.paidAt);
    trendMap.set(key, (trendMap.get(key) ?? 0) + order.grandTotal);
  }
  const spanDays = Math.min(366, Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000)) + 1);
  const trendData: { day: string; revenue: number }[] = [];
  for (let i = 0; i < spanDays; i++) {
    const key = dayKey(addDays(from, i));
    trendData.push({ day: shortDayLabel(key), revenue: trendMap.get(key) ?? 0 });
  }

  const statusData = statusGroups
    .map((group) => ({ name: ORDER_STATUS_LABELS[group.status as OrderStatus], value: group._count._all }))
    .sort((a, b) => b.value - a.value);

  const categoryTotals = new Map<string, { revenue: number; cost: number; quantity: number }>();
  for (const row of itemsByProduct) {
    const product = productMap.get(row.productId);
    if (!product) continue;
    const key = product.category.name;
    const current = categoryTotals.get(key) ?? { revenue: 0, cost: 0, quantity: 0 };
    current.revenue += row._sum.lineTotal ?? 0;
    current.cost += product.purchasePrice * (row._sum.quantity ?? 0);
    current.quantity += row._sum.quantity ?? 0;
    categoryTotals.set(key, current);
  }

  const inv = inventoryAgg[0];
  const exportQuery = (type: string) => `/api/admin/reports/export${buildQuery({ type, from: fromParam, to: toParam })}`;

  return (
    <div>
      <PageHeader title="Reports" description="Sales, product, customer and inventory reports for any date range (Asia/Jakarta)." />

      {rangeWarning && (
        <Alert tone="warning" className="mb-5">
          {rangeWarning}
        </Alert>
      )}

      <Card className="mb-6 p-4">
        <form method="get" action="/admin/reports" className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="from" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
              From
            </label>
            <Input id="from" name="from" type="date" defaultValue={fromParam} className="h-9 w-40" />
          </div>
          <div>
            <label htmlFor="to" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
              To
            </label>
            <Input id="to" name="to" type="date" defaultValue={toParam} className="h-9 w-40" />
          </div>
          <Button type="submit" variant="secondary" size="sm" className="h-9">
            Apply range
          </Button>
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            <span className="mr-1 text-xs text-muted">Quick range:</span>
            {[7, 30, 90].map((days) => {
              const pTo = dayKey(today);
              const pFrom = dayKey(addDays(parseJakartaDate(pTo)!, -(days - 1)));
              return (
                <Link
                  key={days}
                  href={`/admin/reports${buildQuery({ from: pFrom, to: pTo })}`}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium ${fromParam === pFrom && toParam === pTo ? "border-brand-500 bg-brand-50 text-brand-700" : "border-line bg-white text-muted hover:text-navy-900"}`}
                >
                  {days} days
                </Link>
              );
            })}
          </div>
        </form>
        <p className="mt-3 text-xs text-muted">
          Showing {formatDate(from)} to {formatDate(to)} ({spanDays} day{spanDays === 1 ? "" : "s"}). Revenue counts orders that were paid and are not cancelled or refunded.
        </p>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Revenue</p>
            <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{formatIDR(revenue)}</p>
            <p className="mt-1 text-xs text-muted">{paidOrders} paid order{paidOrders === 1 ? "" : "s"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Orders placed</p>
            <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{placedCount}</p>
            <p className="mt-1 text-xs text-muted">Average order value {formatIDR(aov)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Units sold</p>
            <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{unitsSold}</p>
            <p className="mt-1 text-xs text-muted">{newCustomers} new customer{newCustomers === 1 ? "" : "s"} registered</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Refunds issued</p>
            <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{formatIDR(refunds)}</p>
            <p className="mt-1 text-xs text-muted">{refundedCount} refunded payment{refundedCount === 1 ? "" : "s"}</p>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Daily revenue</CardTitle>
              <p className="mt-0.5 text-sm text-muted">Grouped by payment date (WIB)</p>
            </div>
            <a href={exportQuery("sales")} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
              <Download className="size-4" aria-hidden /> Export daily sales CSV
            </a>
          </CardHeader>
          <CardContent>
            {revenue === 0 ? (
              <p className="py-10 text-center text-sm text-muted">No paid orders were recorded in this period.</p>
            ) : (
              <SalesTrendChart data={trendData} />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Orders by status</CardTitle>
              <p className="mt-0.5 text-sm text-muted">Orders placed in range</p>
            </div>
          </CardHeader>
          <CardContent>
            {statusData.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">No orders placed in this period.</p>
            ) : (
              <>
                <StatusPieChart data={statusData} />
                <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  {statusData.map((entry) => (
                    <li key={entry.name} className="flex items-center justify-between gap-2">
                      <span className="truncate text-muted">{entry.name}</span>
                      <span className="font-semibold text-navy-900">{entry.value}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Top products</CardTitle>
            <a href={exportQuery("products")} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
              <Download className="size-4" aria-hidden /> Export CSV
            </a>
          </CardHeader>
          {itemsByProduct.length === 0 ? (
            <CardContent>
              <p className="text-sm text-muted">No product sales in this period.</p>
            </CardContent>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Product</Th>
                  <Th className="text-right">Units</Th>
                  <Th className="text-right">Revenue</Th>
                  <Th className="text-right">Gross margin</Th>
                </tr>
              </thead>
              <tbody>
                {itemsByProduct.map((row) => {
                  const product = productMap.get(row.productId);
                  const quantity = row._sum.quantity ?? 0;
                  const lineTotal = row._sum.lineTotal ?? 0;
                  const cost = (product?.purchasePrice ?? 0) * quantity;
                  return (
                    <tr key={row.productId}>
                      <Td>
                        <p className="font-medium text-navy-900">{product?.name ?? "Unknown product"}</p>
                        <p className="text-xs text-muted">
                          {product?.sku} · {product?.category.name ?? "—"}
                        </p>
                      </Td>
                      <Td className="text-right">{quantity}</Td>
                      <Td className="whitespace-nowrap text-right font-semibold">{formatIDR(lineTotal)}</Td>
                      <Td className={`whitespace-nowrap text-right ${lineTotal - cost >= 0 ? "text-success" : "text-danger"}`}>{formatIDR(lineTotal - cost)}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>

        <div className="space-y-6">
          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle>Top customers by spend</CardTitle>
              <a href={exportQuery("customers")} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
                <Download className="size-4" aria-hidden /> Export CSV
              </a>
            </CardHeader>
            {topCustomers.length === 0 ? (
              <CardContent>
                <p className="text-sm text-muted">No paid orders in this period.</p>
              </CardContent>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Customer</Th>
                    <Th className="text-right">Orders</Th>
                    <Th className="text-right">Spend</Th>
                  </tr>
                </thead>
                <tbody>
                  {topCustomers.map((row) => {
                    const customer = customerMap.get(row.userId);
                    return (
                      <tr key={row.userId}>
                        <Td>
                          <p className="font-medium text-navy-900">{customer?.name ?? "Unknown customer"}</p>
                          <p className="text-xs text-muted">{customer?.email}</p>
                        </Td>
                        <Td className="text-right">{row._count._all}</Td>
                        <Td className="whitespace-nowrap text-right font-semibold">{formatIDR(row._sum.grandTotal ?? 0)}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Sales by category</CardTitle>
            </CardHeader>
            <CardContent>
              {categoryTotals.size === 0 ? (
                <p className="text-sm text-muted">No category sales in this period.</p>
              ) : (
                <ul className="space-y-2.5">
                  {[...categoryTotals.entries()]
                    .sort((a, b) => b[1].revenue - a[1].revenue)
                    .map(([category, totals]) => (
                      <li key={category} className="text-sm">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-medium text-navy-900">{category}</span>
                          <span className="font-semibold">{formatIDR(totals.revenue)}</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                          <div
                            className="h-full rounded-full bg-brand-500"
                            style={{ width: `${Math.max(2, Math.round((totals.revenue / Math.max(1, [...categoryTotals.values()].reduce((s, t) => s + t.revenue, 0))) * 100))}%` }}
                          />
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          {totals.quantity} unit{totals.quantity === 1 ? "" : "s"} · margin {formatIDR(totals.revenue - totals.cost)}
                        </p>
                      </li>
                    ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Payment method mix</CardTitle>
            </CardHeader>
            <CardContent>
              {paymentMix.length === 0 ? (
                <p className="text-sm text-muted">No payments recorded in this period.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {paymentMix.map((row) => (
                    <li key={row.paymentType ?? "unknown"} className="flex items-center justify-between gap-3">
                      <span className="capitalize text-muted">{row.paymentType ? row.paymentType.replace(/_/g, " ") : "Not selected"}</span>
                      <span className="font-semibold text-navy-900">
                        {formatIDR(row._sum.amount ?? 0)} <span className="text-xs font-normal text-muted">({row._count._all})</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {canInventory && (
        <Card className="mt-6">
          <CardHeader>
            <div>
              <CardTitle>Inventory snapshot</CardTitle>
              <p className="mt-0.5 text-sm text-muted">Current stock valuation across all live products (not limited to the date range)</p>
            </div>
            <a href={exportQuery("inventory")} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
              <Download className="size-4" aria-hidden /> Export inventory CSV
            </a>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Units on hand</p>
                <p className="mt-1 font-heading text-xl font-extrabold text-navy-900">{inv?.on_hand ?? 0}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Reserved</p>
                <p className="mt-1 font-heading text-xl font-extrabold text-navy-900">{inv?.reserved ?? 0}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Stock at cost</p>
                <p className="mt-1 font-heading text-xl font-extrabold text-navy-900">{formatIDR(Number(inv?.cost_value ?? 0))}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Stock at retail</p>
                <p className="mt-1 font-heading text-xl font-extrabold text-navy-900">{formatIDR(Number(inv?.retail_value ?? 0))}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Low stock products</p>
                <p className="mt-1 flex items-center gap-2 font-heading text-xl font-extrabold text-navy-900">
                  {lowStockCount[0]?.count ?? 0}
                  {(lowStockCount[0]?.count ?? 0) > 0 && <Badge tone="warning">Action needed</Badge>}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

    </div>
  );
}
