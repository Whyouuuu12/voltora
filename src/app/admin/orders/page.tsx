import type { Metadata } from "next";
import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { ORDER_STATUSES, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type OrderStatus, type PaymentStatus } from "@/lib/types";
import { buildQuery, formatDateTime, formatIDR, parsePage } from "@/lib/utils";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Orders" };

const PER_PAGE = 15;

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage(PERMISSIONS.ORDERS_VIEW);
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim() ?? "";
  const statusRaw = Array.isArray(sp.status) ? sp.status[0] : sp.status;
  const status = ORDER_STATUSES.includes(statusRaw as OrderStatus) ? (statusRaw as OrderStatus) : "";
  const page = parsePage(sp.page);

  const where = {
    ...(status ? { status: status as OrderStatus } : {}),
    ...(q
      ? {
          OR: [
            { orderNumber: { contains: q, mode: "insensitive" as const } },
            { user: { name: { contains: q, mode: "insensitive" as const } } },
            { user: { email: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const [total, orders, grouped] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { placedAt: "desc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        grandTotal: true,
        placedAt: true,
        user: { select: { name: true, email: true } },
        payment: { select: { status: true, paymentType: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.order.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const counts = new Map(grouped.map((g) => [g.status, g._count._all]));
  const allCount = grouped.reduce((sum, g) => sum + g._count._all, 0);
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div>
      <PageHeader title="Orders" description={`${total} order${total === 1 ? "" : "s"} match the current filters.`} />

      <div className="mb-4 flex flex-wrap gap-2">
        <Link
          href={`/admin/orders${buildQuery({ q: q || undefined })}`}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${!status ? "border-brand-500 bg-brand-50 text-brand-700" : "border-line bg-white text-muted hover:text-navy-900"}`}
        >
          All <span className="tabular-nums">{allCount}</span>
        </Link>
        {ORDER_STATUSES.map((s) => {
          const count = counts.get(s) ?? 0;
          const active = status === s;
          return (
            <Link
              key={s}
              href={`/admin/orders${buildQuery({ q: q || undefined, status: s })}`}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${active ? "border-brand-500 bg-brand-50 text-brand-700" : "border-line bg-white text-muted hover:text-navy-900"} ${count === 0 && !active ? "opacity-60" : ""}`}
            >
              {ORDER_STATUS_LABELS[s]} <span className="tabular-nums">{count}</span>
            </Link>
          );
        })}
      </div>

      <Card className="mb-5 p-4">
        <form method="get" action="/admin/orders" className="flex flex-wrap items-end gap-3">
          {status && <input type="hidden" name="status" value={status} />}
          <div className="min-w-56 flex-1">
            <label htmlFor="q" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
              Search
            </label>
            <Input id="q" name="q" defaultValue={q} placeholder="Order number, customer name or email" className="h-9" />
          </div>
          <Button type="submit" variant="secondary" size="sm" className="h-9">
            Search
          </Button>
          {(q || status) && (
            <Button asChild variant="ghost" size="sm" className="h-9">
              <Link href="/admin/orders">Clear filters</Link>
            </Button>
          )}
        </form>
      </Card>

      {orders.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart className="size-8" aria-hidden />}
          title="No orders found"
          description={q || status ? "Try a different search term, status or clear the filters." : "New orders will appear here as customers check out."}
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <thead>
              <tr>
                <Th>Order</Th>
                <Th>Customer</Th>
                <Th>Placed</Th>
                <Th className="text-right">Items</Th>
                <Th className="text-right">Total</Th>
                <Th>Payment</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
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
                  <Td className="text-right">{order._count.items}</Td>
                  <Td className="whitespace-nowrap text-right font-semibold">{formatIDR(order.grandTotal)}</Td>
                  <Td>
                    {order.payment ? (
                      <PaymentStatusBadge status={order.payment.status} label={PAYMENT_STATUS_LABELS[order.payment.status as PaymentStatus]} />
                    ) : (
                      <span className="text-xs text-muted">No payment</span>
                    )}
                  </Td>
                  <Td>
                    <OrderStatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
                  </Td>
                  <Td className="text-right">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/admin/orders/${order.id}`}>Open</Link>
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      <Pagination
        page={Math.min(page, totalPages)}
        totalPages={totalPages}
        buildHref={(p) => `/admin/orders${buildQuery({ q: q || undefined, status: status || undefined, page: p > 1 ? String(p) : undefined })}`}
        className="mt-6"
      />
    </div>
  );
}
