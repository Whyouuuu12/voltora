import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock, MapPin, Package, Truck, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canTransition } from "@/lib/order-status";
import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  type ShipmentStatus,
} from "@/lib/types";
import { formatDateTime, formatIDR } from "@/lib/utils";
import { cancelOrderAction, confirmReceiptAction, createReviewAction, requestReturnAction } from "@/app/actions/account";
import { ActionButton } from "@/components/ui/action-button";
import { ActionForm } from "@/components/ui/action-form";
import { OrderStatusBadge, PaymentStatusBadge, ReturnStatusBadge, ShipmentStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { PayNowButton } from "@/components/shop/pay-now-button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Order details" };

export default async function AccountOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/account/orders/${id}`);
  const order = await prisma.order.findFirst({
    where: { id, userId: user.id },
    include: {
      items: { include: { review: { select: { id: true, rating: true, status: true } } } },
      payment: true,
      shipments: { include: { events: { orderBy: { createdAt: "asc" } } }, orderBy: { createdAt: "asc" } },
      returns: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!order) notFound();

  const payment = order.payment;
  const now = Date.now();
  const expired = order.status === "PENDING_PAYMENT" && order.expiresAt.getTime() <= now;
  const canReview = order.status === "DELIVERED" || order.status === "COMPLETED";
  const deliveredAt = order.deliveredAt ?? order.completedAt;
  const withinReturnWindow = deliveredAt ? now - deliveredAt.getTime() <= 14 * 24 * 60 * 60 * 1000 : false;
  const hasOpenReturn = order.returns.some((r) => r.status === "REQUESTED" || r.status === "APPROVED");
  const timeline: { label: string; at: Date | null }[] = [
    { label: "Order placed", at: order.placedAt },
    { label: "Payment received", at: order.paidAt },
    { label: "Packed", at: order.packedAt },
    { label: "Shipped", at: order.shippedAt },
    { label: "Delivered", at: order.deliveredAt },
    { label: "Completed", at: order.completedAt },
  ];
  const events = timeline.filter((t) => t.at);
  const canCancel = order.status === "PENDING_PAYMENT" && canTransition(order.status, "CANCELLED");
  const canConfirm = order.status === "SHIPPED";

  return (
    <div className="space-y-6">
      <div>
        <Link href="/account/orders" className="text-sm font-medium text-brand-600 hover:underline">
          ← Back to orders
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-2xl font-bold">Order {order.orderNumber}</h2>
            <p className="mt-1 text-sm text-muted">Placed {formatDateTime(order.placedAt)}</p>
          </div>
          <OrderStatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
        </div>
      </div>

      {sp.paid === "1" && order.status !== "PENDING_PAYMENT" && order.status !== "CANCELLED" && (
        <Alert tone="success">Payment confirmed. We are preparing your order for shipment.</Alert>
      )}

      {order.status === "PENDING_PAYMENT" && (
        <Alert tone={expired ? "warning" : "info"} className="space-y-3">
          <div className="flex items-start gap-2">
            <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div>
              {expired ? (
                <p>This payment window closed on {formatDateTime(order.expiresAt)}. The order will be cancelled and reserved stock released automatically.</p>
              ) : (
                <p>
                  Complete payment of <span className="font-semibold">{formatIDR(order.grandTotal)}</span> before{" "}
                  <span className="font-semibold">{formatDateTime(order.expiresAt)}</span>. Stock is reserved for you until then.
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {!expired && <PayNowButton orderId={order.id} size="sm" />}
            {canCancel && (
              <ActionButton action={cancelOrderAction.bind(null, order.id)} variant="outline" size="sm" confirmMessage="Cancel this order and release the reserved stock?">
                Cancel order
              </ActionButton>
            )}
          </div>
        </Alert>
      )}

      {order.status === "CANCELLED" && (
        <Alert tone="warning">
          This order was cancelled{order.cancelReason ? `: ${order.cancelReason.toLowerCase()}` : ""}. Reserved stock was released. You can place a new order at any time.
        </Alert>
      )}
      {order.status === "REFUNDED" && <Alert tone="info">This order was refunded. Funds arrive within 1 to 14 business days depending on your bank or wallet.</Alert>}
      {canConfirm && (
        <Alert tone="success" className="flex flex-wrap items-center justify-between gap-3">
          <span>Your parcel is on the way. Confirm once you have received it to unlock reviews and returns.</span>
          <ActionButton action={confirmReceiptAction.bind(null, order.id)} size="sm">
            Confirm receipt
          </ActionButton>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Package className="size-4 text-brand-500" aria-hidden /> Items
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {order.items.map((item) => (
                <div key={item.id} className="border-b border-line pb-5 last:border-0 last:pb-0">
                  <div className="flex gap-3">
                    {item.productImage ? (
                      <img src={item.productImage} alt={item.productName} width={64} height={64} className="size-16 shrink-0 rounded-control border border-line bg-brand-50 object-cover" />
                    ) : (
                      <span className="size-16 shrink-0 rounded-control border border-line bg-surface" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-navy-900">{item.productName}</p>
                      <p className="text-xs text-muted">SKU {item.productSku}</p>
                      <p className="mt-1 text-sm text-muted">
                        {item.quantity} × {formatIDR(item.unitPrice)}
                      </p>
                    </div>
                    <p className="font-heading text-sm font-bold text-navy-900">{formatIDR(item.lineTotal)}</p>
                  </div>

                  {item.review && (
                    <p className="mt-3 rounded-control bg-surface px-3 py-2 text-xs text-muted">
                      Your review: {item.review.rating}/5 stars · status{" "}
                      <span className="font-semibold text-navy-900">
                        {item.review.status === "PENDING" ? "Awaiting moderation" : item.review.status === "APPROVED" ? "Published" : "Hidden by moderator"}
                      </span>
                    </p>
                  )}
                  {canReview && !item.review && (
                    <details className="mt-3 rounded-control border border-line bg-surface/60 px-4 py-3">
                      <summary className="cursor-pointer text-sm font-semibold text-brand-600">Write a review for this item</summary>
                      <div className="mt-3">
                        <ActionForm action={createReviewAction} submitLabel="Submit review" pendingText="Submitting..." buttonSize="sm" successText="Review submitted.">
                          <input type="hidden" name="orderItemId" value={item.id} />
                          <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
                            <Field label="Rating" htmlFor={`rating-${item.id}`}>
                              <Select id={`rating-${item.id}`} name="rating" defaultValue="5" required>
                                {[5, 4, 3, 2, 1].map((n) => (
                                  <option key={n} value={n}>
                                    {n} star{n === 1 ? "" : "s"}
                                  </option>
                                ))}
                              </Select>
                            </Field>
                            <Field label="Title (optional)" htmlFor={`title-${item.id}`}>
                              <Input id={`title-${item.id}`} name="title" maxLength={80} placeholder="Sum it up in a few words" />
                            </Field>
                          </div>
                          <Field label="Your review" htmlFor={`comment-${item.id}`} hint="At least 10 characters. Reviews are checked by our team before publishing.">
                            <Textarea id={`comment-${item.id}`} name="comment" required minLength={10} maxLength={1000} rows={3} placeholder="How did the product perform for you?" />
                          </Field>
                        </ActionForm>
                      </div>
                    </details>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Order timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-3">
                {events.map((event) => (
                  <li key={event.label} className="flex items-start gap-3 text-sm">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                    <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-navy-900">{event.label}</span>
                      <span className="text-xs text-muted">{formatDateTime(event.at)}</span>
                    </div>
                  </li>
                ))}
                {order.cancelledAt && (
                  <li className="flex items-start gap-3 text-sm">
                    <span className="mt-1 size-2 shrink-0 rounded-full bg-danger" aria-hidden />
                    <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-navy-900">Cancelled{order.cancelReason ? ` — ${order.cancelReason}` : ""}</span>
                      <span className="text-xs text-muted">{formatDateTime(order.cancelledAt)}</span>
                    </div>
                  </li>
                )}
              </ol>
            </CardContent>
          </Card>

          {order.shipments.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Truck className="size-4 text-brand-500" aria-hidden /> Delivery tracking
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                {order.shipments.map((shipment) => (
                  <div key={shipment.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm">
                        <p className="font-semibold text-navy-900">{shipment.courier ?? "Courier"} · {shipment.service ?? order.shippingMethodName}</p>
                        <p className="text-xs text-muted">
                          Tracking number: {shipment.trackingNumber ? <span className="font-mono text-navy-900">{shipment.trackingNumber}</span> : "Assigned when handed to the courier"}
                        </p>
                      </div>
                      <ShipmentStatusBadge status={shipment.status as ShipmentStatus} />
                    </div>
                    <ol className="mt-4 space-y-3 border-l border-line pl-5">
                      {shipment.events.map((event) => (
                        <li key={event.id} className="relative text-sm">
                          <span className="absolute -left-[26px] top-1.5 size-2.5 rounded-full border-2 border-white bg-brand-500" aria-hidden />
                          <p className="font-medium text-navy-900">{event.status.replace(/_/g, " ")}</p>
                          {event.note && <p className="text-xs text-muted">{event.note}</p>}
                          <p className="text-xs text-muted">
                            {formatDateTime(event.createdAt)}
                            {event.location ? ` · ${event.location}` : ""}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Returns &amp; refunds</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {order.returns.length > 0 ? (
                <ul className="space-y-3">
                  {order.returns.map((ret) => (
                    <li key={ret.id} className="rounded-control border border-line p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <ReturnStatusBadge status={ret.status} />
                        <span className="text-xs text-muted">Requested {formatDateTime(ret.createdAt)}</span>
                      </div>
                      <p className="mt-2 text-ink/90">{ret.reason}</p>
                      {ret.adminNote && <p className="mt-2 text-xs text-muted">Update from Voltora: {ret.adminNote}</p>}
                      {ret.refundAmount != null && <p className="mt-1 text-xs font-medium text-success">Refund recorded: {formatIDR(ret.refundAmount)}</p>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">No return requests for this order.</p>
              )}
              {canReview && withinReturnWindow && !hasOpenReturn && (
                <details className="rounded-control border border-line bg-surface/60 px-4 py-3">
                  <summary className="cursor-pointer text-sm font-semibold text-brand-600">Request a return</summary>
                  <div className="mt-3">
                    <ActionForm action={requestReturnAction} submitLabel="Submit return request" pendingText="Submitting..." buttonSize="sm">
                      <input type="hidden" name="orderId" value={order.id} />
                      <Field label="What is wrong with the order?" htmlFor="return-reason" hint="Returns can be requested within 14 days of delivery. Our team will review and contact you with next steps.">
                        <Textarea id="return-reason" name="reason" required minLength={10} maxLength={500} rows={3} placeholder="Describe the issue, for example a damaged item or a wrong model delivered." />
                      </Field>
                    </ActionForm>
                  </div>
                </details>
              )}
              {canReview && !withinReturnWindow && <p className="text-xs text-muted">The 14-day return window for this order has passed.</p>}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wallet className="size-4 text-brand-500" aria-hidden /> Payment summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted">Subtotal</span>
                <span>{formatIDR(order.subtotal)}</span>
              </div>
              {order.discountTotal > 0 && (
                <div className="flex justify-between text-success">
                  <span>Coupon {order.couponCode}</span>
                  <span>−{formatIDR(order.discountTotal)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted">Tax</span>
                <span>{formatIDR(order.taxTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Shipping ({order.shippingMethodName})</span>
                <span>{formatIDR(order.shippingCost)}</span>
              </div>
              <div className="flex justify-between border-t border-line pt-3">
                <span className="font-semibold text-navy-900">Total</span>
                <span className="font-heading text-lg font-extrabold text-navy-900">{formatIDR(order.grandTotal)}</span>
              </div>
              {payment && (
                <div className="mt-3 space-y-2 border-t border-line pt-3 text-xs text-muted">
                  <div className="flex items-center justify-between">
                    <span>Payment status</span>
                    <PaymentStatusBadge status={payment.status} label={PAYMENT_STATUS_LABELS[payment.status]} />
                  </div>
                  <p>Method: {payment.paymentType ? payment.paymentType.replace(/_/g, " ") : "Chosen at payment page"}</p>
                  <p>Provider: {payment.provider === "MOCK" ? "Mock simulator" : "Midtrans"}</p>
                  {payment.transactionId && <p className="font-mono">Transaction: {payment.transactionId}</p>}
                  {payment.paidAt && <p>Paid {formatDateTime(payment.paidAt)}</p>}
                  {payment.refundAmount != null && <p>Refunded {formatIDR(payment.refundAmount)}</p>}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="size-4 text-brand-500" aria-hidden /> Shipping address
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <p className="font-semibold text-navy-900">{order.shippingRecipient}</p>
              <p className="text-muted">{order.shippingPhone}</p>
              <p className="mt-1 text-muted">
                {order.shippingLine1}
                {order.shippingLine2 ? `, ${order.shippingLine2}` : ""}
              </p>
              <p className="text-muted">
                {order.shippingCity}, {order.shippingProvince} {order.shippingPostalCode}
              </p>
              <p className="text-muted">{order.shippingCountry}</p>
              {order.notes && (
                <p className="mt-3 rounded-control bg-surface px-3 py-2 text-xs text-muted">
                  <span className="font-semibold text-navy-900">Notes:</span> {order.notes}
                </p>
              )}
            </CardContent>
          </Card>

          <Button asChild variant="outline" className="w-full">
            <Link href="/products">Continue shopping</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
