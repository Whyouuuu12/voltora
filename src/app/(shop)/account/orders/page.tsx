import type { Metadata } from "next";
import Link from "next/link";
import { Package } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ORDER_STATUSES, ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/types";
import { buildQuery, formatDateTime, formatIDR, parsePage } from "@/lib/utils";
import { OrderStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My orders" };

const PER_PAGE = 10;

export default async function AccountOrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser("/account/orders");
  const sp = await searchParams;
  const rawStatus = Array.isArray(sp.status) ? sp.status[0] : sp.status;
  const status = ORDER_STATUSES.includes(rawStatus as OrderStatus) ? (rawStatus as OrderStatus) : undefined;
  const page = parsePage(sp.page);
  const where = { userId: user.id, ...(status ? { status } : {}) };

  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      include: {
        payment: { select: { status: true, paymentType: true } },
        items: { select: { id: true, productName: true, quantity: true, productImage: true }, take: 3 },
        _count: { select: { items: true } },
      },
    }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">My orders</h2>
          <p className="mt-1 text-sm text-muted">Track payments, deliveries and returns.</p>
        </div>
        <form method="get" action="/account/orders" className="flex items-center gap-2">
          <label htmlFor="order-status-filter" className="text-sm font-medium text-navy-900">
            Status
          </label>
          <Select id="order-status-filter" name="status" defaultValue={status ?? ""} className="h-9 w-44 text-sm">
            <option value="">All statuses</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <Button type="submit" size="sm" variant="outline">
            Filter
          </Button>
        </form>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          icon={<Package className="size-8" aria-hidden />}
          title={status ? "No orders with this status" : "No orders yet"}
          description={status ? "Try a different status filter." : "When you place an order it will appear here with its payment and delivery progress."}
          action={
            <Button asChild>
              <Link href="/products">Browse products</Link>
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {orders.map((order) => (
            <li key={order.id} className="rounded-card border border-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Link href={`/account/orders/${order.id}`} className="font-heading text-base font-bold text-navy-900 hover:text-brand-600">
                    {order.orderNumber}
                  </Link>
                  <p className="text-xs text-muted">
                    Placed {formatDateTime(order.placedAt)} · {order._count.items} product line{order._count.items === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <OrderStatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
                  <span className="font-heading text-base font-bold text-navy-900">{formatIDR(order.grandTotal)}</span>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {order.items.slice(0, 3).map((item) =>
                  item.productImage ? (
                    <img key={item.id} src={item.productImage} alt={item.productName} width={40} height={40} className="size-10 rounded-control border border-line bg-brand-50 object-cover" title={item.productName} />
                  ) : null,
                )}
                <span className="text-xs text-muted">
                  {order.items.map((i) => `${i.productName}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`).join(", ")}
                  {order._count.items > 3 ? ` +${order._count.items - 3} more` : ""}
                </span>
                <Button asChild size="sm" variant="outline" className="ml-auto">
                  <Link href={`/account/orders/${order.id}`}>View details</Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Pagination
        page={Math.min(page, totalPages)}
        totalPages={totalPages}
        buildHref={(p) => `/account/orders${buildQuery({ status, page: p > 1 ? String(p) : undefined })}`}
        className="mt-6"
      />
    </div>
  );
}
