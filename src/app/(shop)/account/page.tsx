import type { Metadata } from "next";
import Link from "next/link";
import { Bell, Heart, Package, Truck } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateTime, formatIDR } from "@/lib/utils";
import { ORDER_STATUS_LABELS } from "@/lib/types";
import { OrderStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Account overview" };

export default async function AccountOverviewPage() {
  const user = await requireUser("/account");
  const [orders, ordersCount, activeCount, deliveredCount, wishlistCount, unreadCount, recentOrders, profile] = await Promise.all([
    prisma.order.findMany({ where: { userId: user.id }, select: { grandTotal: true, status: true } }),
    prisma.order.count({ where: { userId: user.id } }),
    prisma.order.count({ where: { userId: user.id, status: { in: ["PENDING_PAYMENT", "PAID", "PROCESSING", "PACKED", "SHIPPED"] } } }),
    prisma.order.count({ where: { userId: user.id, status: { in: ["DELIVERED", "COMPLETED"] } } }),
    prisma.wishlistItem.count({ where: { wishlist: { userId: user.id } } }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    prisma.order.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 5, include: { items: { select: { productName: true, quantity: true } } } }),
    prisma.customerProfile.findUnique({ where: { userId: user.id } }),
  ]);
  const totalSpent = orders.filter((o) => ["PAID", "PROCESSING", "PACKED", "SHIPPED", "DELIVERED", "COMPLETED"].includes(o.status)).reduce((sum, o) => sum + o.grandTotal, 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-start gap-3">
            <span className="inline-flex size-10 items-center justify-center rounded-control bg-brand-50 text-brand-600"><Package className="size-5" aria-hidden /></span>
            <div>
              <p className="text-xs text-muted">Orders placed</p>
              <p className="font-heading text-2xl font-extrabold text-navy-900">{ordersCount}</p>
              <p className="text-xs text-muted">{ordersCount - activeCount} finished · {activeCount} in progress</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-start gap-3">
            <span className="inline-flex size-10 items-center justify-center rounded-control bg-brand-50 text-brand-600"><Truck className="size-5" aria-hidden /></span>
            <div>
              <p className="text-xs text-muted">Delivered orders</p>
              <p className="font-heading text-2xl font-extrabold text-navy-900">{deliveredCount}</p>
              <p className="text-xs text-muted">Reviews can be left on these</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-start gap-3">
            <span className="inline-flex size-10 items-center justify-center rounded-control bg-brand-50 text-brand-600"><Heart className="size-5" aria-hidden /></span>
            <div>
              <p className="text-xs text-muted">Wishlist items</p>
              <p className="font-heading text-2xl font-extrabold text-navy-900">{wishlistCount}</p>
              <Link href="/account/wishlist" className="text-xs font-medium text-brand-600 hover:underline">Open wishlist</Link>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-start gap-3">
            <span className="inline-flex size-10 items-center justify-center rounded-control bg-brand-50 text-brand-600"><Bell className="size-5" aria-hidden /></span>
            <div>
              <p className="text-xs text-muted">Unread notifications</p>
              <p className="font-heading text-2xl font-extrabold text-navy-900">{unreadCount}</p>
              <Link href="/account/notifications" className="text-xs font-medium text-brand-600 hover:underline">View notifications</Link>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent orders</CardTitle>
          <Button asChild variant="outline" size="sm">
            <Link href="/account/orders">View all orders</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {recentOrders.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-sm text-muted">You have not placed an order yet.</p>
              <Button asChild className="mt-3">
                <Link href="/products">Browse products</Link>
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {recentOrders.map((order) => (
                <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <Link href={`/account/orders/${order.id}`} className="font-semibold text-navy-900 hover:text-brand-600">
                      {order.orderNumber}
                    </Link>
                    <p className="text-xs text-muted">
                      {formatDateTime(order.placedAt)} · {order.items.reduce((n, i) => n + i.quantity, 0)} item(s)
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <OrderStatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
                    <span className="font-semibold text-navy-900">{formatIDR(order.grandTotal)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Account details</CardTitle>
          <Button asChild variant="outline" size="sm">
            <Link href="/account/profile">Edit profile</Link>
          </Button>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">Name</dt>
              <dd className="font-medium text-navy-900">{profile?.fullName ?? user.name}</dd>
            </div>
            <div>
              <dt className="text-muted">Email</dt>
              <dd className="font-medium text-navy-900">{user.email}</dd>
            </div>
            <div>
              <dt className="text-muted">Phone</dt>
              <dd className="font-medium text-navy-900">{user.phone ?? "Not set"}</dd>
            </div>
            <div>
              <dt className="text-muted">Paid to date</dt>
              <dd className="font-medium text-navy-900">{formatIDR(totalSpent)}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
