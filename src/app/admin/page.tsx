import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, ClipboardList, PackageCheck, Star, Wallet } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { REVENUE_ORDER_STATUSES, addDays, dayKey, jakartaMonthStart, shortDayLabel } from "@/lib/reporting";
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type OrderStatus, type PaymentStatus } from "@/lib/types";
import { formatDate, formatDateTime, formatIDR } from "@/lib/utils";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/ui/badge";
import { Alert, Card, CardContent, CardHeader, CardTitle, PageHeader, Table, Td, Th } from "@/components/ui/card";
import { OrdersChart, RevenueChart, type DailyPoint } from "@/components/admin/overview-charts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dashboard" };

function percentChange(current: number, previous: number): string | null {
  if (previous === 0) return current === 0 ? "0%" : null;
  const change = Math.round(((current - previous) / previous) * 100);
  return `${change > 0 ? "+" : ""}${change}%`;
}

export default async function AdminOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireStaffPage(PERMISSIONS.DASHBOARD_VIEW);
  const sp = await searchParams;
  const denied = sp.denied === "1";
  const canOrders = hasPermission(user.permissions, PERMISSIONS.ORDERS_VIEW);
  const canInventory = hasPermission(user.permissions, PERMISSIONS.INVENTORY_VIEW);
  const canReviews = hasPermission(user.permissions, PERMISSIONS.REVIEWS_MODERATE);

  const now = new Date();
  const thisMonth = { from: jakartaMonthStart(0, now), toExclusive: jakartaMonthStart(1, now) };
  const lastMonth = { from: jakartaMonthStart(-1, now), toExclusive: thisMonth.from };
  const chartStart = addDays(new Date(`${dayKey(now)}T00:00:00+07:00`), -13);

  const [monthRevenue, lastMonthRevenue, monthOrders, lastMonthOrders, pendingPayment, awaitingProcessing] = canOrders
    ? await Promise.all([
        prisma.order.aggregate({ _sum: { grandTotal: true }, _count: { _all: true }, where: { status: { in: [...REVENUE_ORDER_STATUSES] }, paidAt: { gte: thisMonth.from, lt: thisMonth.toExclusive } } }),
        prisma.order.aggregate({ _sum: { grandTotal: true }, where: { status: { in: [...REVENUE_ORDER_STATUSES] }, paidAt: { gte: lastMonth.from, lt: lastMonth.toExclusive } } }),
        prisma.order.count({ where: { placedAt: { gte: thisMonth.from, lt: thisMonth.toExclusive } } }),
        prisma.order.count({ where: { placedAt: { gte: lastMonth.from, lt: lastMonth.toExclusive } } }),
        prisma.order.count({ where: { status: "PENDING_PAYMENT" } }),
        prisma.order.count({ where: { status: "PAID" } }),
      ])
    : [null, null, 0, 0, 0, 0];

  const [recentOrders, chartOrders, lowStock, pendingReviews, totalProducts] = await Promise.all([
    canOrders
      ? prisma.order.findMany({
          orderBy: { placedAt: "desc" },
          take: 6,
          select: {
            id: true,
            orderNumber: true,
            status: true,
            grandTotal: true,
            placedAt: true,
            user: { select: { name: true, email: true } },
            payment: { select: { status: true } },
          },
        })
      : [],
    canOrders
      ? prisma.order.findMany({
          where: { placedAt: { gte: chartStart } },
          select: { placedAt: true, grandTotal: true, paidAt: true, status: true },
        })
      : [],
    canInventory
      ? prisma.$queryRaw<{ productId: string; name: string; sku: string; available: number; minStock: number }[]>`
          SELECT i."productId", p."name", p."sku", (i."quantity" - i."reserved")::int AS available, i."minStock"
          FROM "inventory" i JOIN "products" p ON p."id" = i."productId"
          WHERE p."deletedAt" IS NULL AND p."status" = 'ACTIVE' AND (i."quantity" - i."reserved") <= i."minStock"
          ORDER BY (i."quantity" - i."reserved") ASC LIMIT 5
        `
      : [],
    canReviews ? prisma.review.count({ where: { status: "PENDING" } }) : 0,
    canInventory || hasPermission(user.permissions, PERMISSIONS.PRODUCTS_VIEW) ? prisma.product.count({ where: { deletedAt: null } }) : 0,
  ]);

  const dayKeys = Array.from({ length: 14 }, (_, i) => dayKey(addDays(chartStart, i)));
  const indexByKey = new Map(dayKeys.map((key, i) => [key, i]));
  const days: DailyPoint[] = dayKeys.map((key) => ({ day: shortDayLabel(key), revenue: 0, orders: 0 }));
  for (const order of chartOrders) {
    const placedIndex = indexByKey.get(dayKey(order.placedAt));
    if (placedIndex != null) days[placedIndex]!.orders += 1;
    if (order.paidAt && (REVENUE_ORDER_STATUSES as readonly string[]).includes(order.status)) {
      const paidIndex = indexByKey.get(dayKey(order.paidAt));
      if (paidIndex != null) days[paidIndex]!.revenue += order.grandTotal;
    }
  }

  const revenue = monthRevenue?._sum.grandTotal ?? 0;
  const revenueChange = percentChange(revenue, lastMonthRevenue?._sum.grandTotal ?? 0);
  const ordersChange = percentChange(monthOrders, lastMonthOrders);

  return (
    <div>
      <PageHeader title={`Welcome, ${user.name.split(" ")[0]}`} description="Store performance at a glance. Figures update as orders and stock change." />

      {denied && (
        <Alert tone="warning" className="mb-5">
          You do not have permission to open that page. The link is hidden for your role, and the page itself also rejects the request.
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {canOrders ? (
          <>
            <Card>
              <CardContent>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Revenue this month</p>
                  <Wallet className="size-4 text-brand-500" aria-hidden />
                </div>
                <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{formatIDR(revenue)}</p>
                <p className="mt-1 text-xs text-muted">
                  {revenueChange ? `${revenueChange} vs last month · ` : ""}
                  {monthRevenue?._count._all ?? 0} paid orders
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Orders placed this month</p>
                  <PackageCheck className="size-4 text-brand-500" aria-hidden />
                </div>
                <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{monthOrders}</p>
                <p className="mt-1 text-xs text-muted">{ordersChange ? `${ordersChange} vs last month` : "No orders last month to compare"}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Awaiting payment</p>
                  <ClipboardList className="size-4 text-warning" aria-hidden />
                </div>
                <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{pendingPayment}</p>
                <p className="mt-1 text-xs text-muted">Orders with reserved stock not yet paid</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Ready to process</p>
                  <ArrowUpRight className="size-4 text-brand-500" aria-hidden />
                </div>
                <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{awaitingProcessing}</p>
                <p className="mt-1 text-xs text-muted">Paid orders waiting to be packed</p>
              </CardContent>
            </Card>
          </>
        ) : (
          <Card>
            <CardContent>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Active products</p>
              <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{totalProducts}</p>
            </CardContent>
          </Card>
        )}
      </div>

      {canOrders && (
        <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Revenue, last 14 days</CardTitle>
                <p className="mt-0.5 text-sm text-muted">Paid orders by payment date (Asia/Jakarta)</p>
              </div>
            </CardHeader>
            <CardContent>
              <RevenueChart data={days} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Orders placed, last 14 days</CardTitle>
                <p className="mt-0.5 text-sm text-muted">All new orders including unpaid</p>
              </div>
            </CardHeader>
            <CardContent>
              <OrdersChart data={days} />
            </CardContent>
          </Card>
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        {canOrders && (
          <Card>
            <CardHeader>
              <CardTitle>Latest orders</CardTitle>
              <Link href="/admin/orders" className="text-sm font-medium text-brand-600 hover:underline">
                View all orders
              </Link>
            </CardHeader>
            {recentOrders.length === 0 ? (
              <CardContent>
                <p className="text-sm text-muted">No orders have been placed yet.</p>
              </CardContent>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Order</Th>
                    <Th>Customer</Th>
                    <Th>Placed</Th>
                    <Th>Total</Th>
                    <Th>Payment</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-surface/60">
                      <Td>
                        <Link href={`/admin/orders/${order.id}`} className="font-mono text-xs font-semibold text-brand-600 hover:underline">
                          {order.orderNumber}
                        </Link>
                      </Td>
                      <Td>
                        <p className="font-medium text-navy-900">{order.user.name}</p>
                        <p className="text-xs text-muted">{order.user.email}</p>
                      </Td>
                      <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(order.placedAt)}</Td>
                      <Td className="whitespace-nowrap font-semibold">{formatIDR(order.grandTotal)}</Td>
                      <Td>
                        {order.payment ? (
                          <PaymentStatusBadge status={order.payment.status} label={PAYMENT_STATUS_LABELS[order.payment.status as PaymentStatus]} />
                        ) : (
                          <span className="text-xs text-muted">None</span>
                        )}
                      </Td>
                      <Td>
                        <OrderStatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status as OrderStatus]} />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        )}

        <div className="space-y-6">
          {canInventory && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="size-4 text-warning" aria-hidden /> Low stock
                </CardTitle>
                <Link href="/admin/inventory" className="text-sm font-medium text-brand-600 hover:underline">
                  Inventory
                </Link>
              </CardHeader>
              <CardContent>
                {lowStock.length === 0 ? (
                  <p className="text-sm text-muted">No active products are at or below their minimum stock level.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {lowStock.map((row) => (
                      <li key={row.productId} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                        <Link href={`/admin/inventory/${row.productId}`} className="min-w-0">
                          <p className="truncate text-sm font-medium text-navy-900 hover:text-brand-600">{row.name}</p>
                          <p className="text-xs text-muted">
                            {row.sku} · min {row.minStock}
                          </p>
                        </Link>
                        <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${row.available <= 0 ? "bg-danger-bg text-danger" : "bg-warning-bg text-warning"}`}>
                          {Math.max(0, row.available)} available
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          )}

          {canReviews && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Star className="size-4 text-warning" aria-hidden /> Reviews awaiting moderation
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-3">
                <p className="font-heading text-2xl font-extrabold text-navy-900">{pendingReviews}</p>
                <Link href="/admin/reviews?status=PENDING" className="text-sm font-medium text-brand-600 hover:underline">
                  Review now
                </Link>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>System status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Payment gateway</span>
                <span className="font-medium text-navy-900">
                  {process.env.PAYMENT_PROVIDER === "mock" && process.env.NODE_ENV !== "production" ? "Mock simulator (development)" : process.env.MIDTRANS_SERVER_KEY ? "Midtrans" : "Not configured"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Today</span>
                <span className="font-medium text-navy-900">{formatDate(now)}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
