import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin, RotateCcw, Star } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { REVENUE_ORDER_STATUSES } from "@/lib/reporting";
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type OrderStatus, type PaymentStatus, type ReturnStatus } from "@/lib/types";
import { formatDate, formatDateTime, formatIDR } from "@/lib/utils";
import { setCustomerStatusAction } from "@/app/actions/admin/customers";
import { ActionForm } from "@/components/ui/action-form";
import { Badge, OrderStatusBadge, PaymentStatusBadge, ReturnStatusBadge } from "@/components/ui/badge";
import { Alert, Card, CardContent, CardHeader, CardTitle, PageHeader, Table, Td, Th } from "@/components/ui/card";
import { Field, Hidden, Textarea } from "@/components/ui/form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Customer detail" };

export default async function AdminCustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const staff = await requireStaffPage(PERMISSIONS.CUSTOMERS_VIEW);
  const canManage = hasPermission(staff.permissions, PERMISSIONS.CUSTOMERS_MANAGE);
  const canOrders = hasPermission(staff.permissions, PERMISSIONS.ORDERS_VIEW);

  const customer = await prisma.user.findFirst({
    where: { id, deletedAt: null, roles: { some: { role: { name: "CUSTOMER" } } } },
    include: {
      profile: true,
      addresses: { where: { deletedAt: null }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
      orders: { orderBy: { placedAt: "desc" }, take: 10, select: { id: true, orderNumber: true, status: true, grandTotal: true, placedAt: true, payment: { select: { status: true } } } },
      _count: { select: { orders: true, reviews: true } },
    },
  });
  if (!customer) notFound();

  const [spend, lastOrder, returns] = await Promise.all([
    prisma.order.aggregate({ _sum: { grandTotal: true }, where: { userId: customer.id, status: { in: [...REVENUE_ORDER_STATUSES] } } }),
    prisma.order.findFirst({ where: { userId: customer.id }, orderBy: { placedAt: "desc" }, select: { placedAt: true } }),
    prisma.returnRequest.findMany({ where: { userId: customer.id }, orderBy: { createdAt: "desc" }, take: 5, include: { order: { select: { orderNumber: true, id: true } } } }),
  ]);

  return (
    <div>
      <Link href="/admin/customers" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Back to customers
      </Link>
      <PageHeader
        title={customer.name}
        description={`${customer.email} Â· Joined ${formatDate(customer.createdAt)}`}
        actions={<Badge tone={customer.status === "ACTIVE" ? "success" : "danger"}>{customer.status === "ACTIVE" ? "Active" : "Suspended"}</Badge>}
      />

      {staff.id === customer.id ? <Alert tone="info" className="mb-5">This is your own account.</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Paid orders</p>
            <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{customer._count.orders}</p>
            <p className="mt-1 text-xs text-muted">All orders placed: {customer._count.orders}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Lifetime spend</p>
            <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{formatIDR(spend._sum.grandTotal ?? 0)}</p>
            <p className="mt-1 text-xs text-muted">Paid and unrefunded orders</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Last order</p>
            <p className="mt-2 font-heading text-lg font-extrabold text-navy-900">{lastOrder ? formatDate(lastOrder.placedAt) : "No orders yet"}</p>
            <p className="mt-1 text-xs text-muted">Last sign-in: {customer.lastLoginAt ? formatDateTime(customer.lastLoginAt) : "Never"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Reviews written</p>
            <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{customer._count.reviews}</p>
            <p className="mt-1 text-xs text-muted">Total product reviews</p>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          {canOrders && (
            <Card className="overflow-hidden">
              <CardHeader>
                <CardTitle>Recent orders</CardTitle>
                <span className="text-xs text-muted">Latest 10 orders</span>
              </CardHeader>
              {customer.orders.length === 0 ? (
                <CardContent>
                  <p className="text-sm text-muted">This customer has not placed an order yet.</p>
                </CardContent>
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <Th>Order</Th>
                      <Th>Placed</Th>
                      <Th className="text-right">Total</Th>
                      <Th>Payment</Th>
                      <Th>Status</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {customer.orders.map((order) => (
                      <tr key={order.id} className="hover:bg-surface/60">
                        <Td>
                          <Link href={`/admin/orders/${order.id}`} className="font-mono text-xs font-semibold text-brand-600 hover:underline">
                            {order.orderNumber}
                          </Link>
                        </Td>
                        <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(order.placedAt)}</Td>
                        <Td className="whitespace-nowrap text-right font-semibold">{formatIDR(order.grandTotal)}</Td>
                        <Td>
                          {order.payment ? <PaymentStatusBadge status={order.payment.status} label={PAYMENT_STATUS_LABELS[order.payment.status as PaymentStatus]} /> : "â€”"}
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

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="size-4 text-brand-500" aria-hidden /> Addresses
              </CardTitle>
            </CardHeader>
            <CardContent>
              {customer.addresses.length === 0 ? (
                <p className="text-sm text-muted">No addresses saved.</p>
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {customer.addresses.map((address) => (
                    <li key={address.id} className="rounded-control border border-line p-3 text-sm">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-navy-900">{address.label}</p>
                        {address.isDefault && <Badge tone="info">Default</Badge>}
                      </div>
                      <p className="mt-1 text-navy-900">{address.recipientName}</p>
                      <p className="text-xs text-muted">{address.phone}</p>
                      <p className="mt-1 text-xs text-muted">
                        {address.line1}
                        {address.line2 ? `, ${address.line2}` : ""}, {address.city}, {address.province} {address.postalCode}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {returns.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <RotateCcw className="size-4 text-brand-500" aria-hidden /> Return requests
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3">
                  {returns.map((ret) => (
                    <li key={ret.id} className="rounded-control border border-line p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link href={`/admin/orders/${ret.order.id}`} className="font-mono text-xs font-semibold text-brand-600 hover:underline">
                          {ret.order.orderNumber}
                        </Link>
                        <ReturnStatusBadge status={ret.status as ReturnStatus} />
                      </div>
                      <p className="mt-1 text-ink/90">{ret.reason}</p>
                      <p className="mt-1 text-xs text-muted">
                        {formatDateTime(ret.createdAt)}
                        {ret.refundAmount != null ? ` Â· refunded ${formatIDR(ret.refundAmount)}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Profile</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-muted">Full name</span>
                <span className="text-right font-medium text-navy-900">{customer.profile?.fullName ?? customer.name}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Email</span>
                <span className="text-right font-medium text-navy-900">{customer.email}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Phone</span>
                <span className="text-right font-medium text-navy-900">{customer.phone ?? "â€”"}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Date of birth</span>
                <span className="text-right font-medium text-navy-900">{customer.profile?.dateOfBirth ? formatDate(customer.profile.dateOfBirth) : "â€”"}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Gender</span>
                <span className="text-right font-medium text-navy-900">{customer.profile?.gender ?? "â€”"}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Email verified</span>
                <span className="text-right font-medium text-navy-900">{customer.emailVerifiedAt ? formatDate(customer.emailVerifiedAt) : "Not yet"}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Reviews</span>
                <span className="flex items-center gap-1 text-right font-medium text-navy-900">
                  <Star className="size-3.5 text-warning" aria-hidden /> {customer._count.reviews}
                </span>
              </div>
            </CardContent>
          </Card>

          {canManage && (
            <Card>
              <CardHeader>
                <CardTitle>Account status</CardTitle>
              </CardHeader>
              <CardContent>
                {customer.status === "ACTIVE" ? (
                  <ActionForm
                    action={setCustomerStatusAction}
                    submitLabel="Suspend account"
                    pendingText="Suspending..."
                    buttonVariant="danger"
                    buttonClassName="w-full"
                    confirmMessage={`Suspend ${customer.email}? All active sessions are signed out immediately.`}
                  >
                    <Hidden name="userId" value={customer.id} />
                    <Hidden name="status" value="SUSPENDED" />
                    <Field label="Reason (shown to the customer)" htmlFor="suspend-reason">
                      <Textarea id="suspend-reason" name="reason" rows={2} maxLength={200} placeholder="For example: repeated fraudulent orders" />
                    </Field>
                  </ActionForm>
                ) : (
                  <ActionForm
                    action={setCustomerStatusAction}
                    submitLabel="Reactivate account"
                    pendingText="Reactivating..."
                    buttonClassName="w-full"
                    successText="Customer reactivated."
                  >
                    <Hidden name="userId" value={customer.id} />
                    <Hidden name="status" value="ACTIVE" />
                    <p className="text-sm text-muted">Suspended customers cannot sign in or place orders. Reactivate to restore access.</p>
                  </ActionForm>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
