import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CreditCard, History, MapPin, Package, RotateCcw, Truck, User } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS, type PermissionKey, hasPermission } from "@/lib/permissions";
import { canTransition } from "@/lib/order-status";
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type PaymentStatus, type ReturnStatus, type ShipmentStatus } from "@/lib/types";
import { formatDateTime, formatIDR } from "@/lib/utils";
import {
  addShipmentEventAction,
  adminCancelOrderAction,
  adminRefundOrderAction,
  advanceOrderAction,
  resolveReturnAction,
  shipOrderAction,
} from "@/app/actions/admin/orders";
import { ActionForm } from "@/components/ui/action-form";
import { Badge, OrderStatusBadge, PaymentStatusBadge, ReturnStatusBadge, ShipmentStatusBadge } from "@/components/ui/badge";
import { Alert, Card, CardContent, CardHeader, CardTitle, PageHeader, Table, Td, Th } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Order detail" };

const ADVANCE: { target: "PROCESSING" | "PACKED" | "DELIVERED" | "COMPLETED"; label: string; permission: PermissionKey; hint: string }[] = [
  { target: "PROCESSING", label: "Start processing", permission: PERMISSIONS.ORDERS_PACK, hint: "Pick and prepare the items." },
  { target: "PACKED", label: "Mark as packed", permission: PERMISSIONS.ORDERS_PACK, hint: "Ready for courier pickup." },
  { target: "DELIVERED", label: "Mark as delivered", permission: PERMISSIONS.ORDERS_SHIP, hint: "Courier confirmed delivery." },
  { target: "COMPLETED", label: "Mark as completed", permission: PERMISSIONS.ORDERS_MANAGE, hint: "Close the order after delivery." },
];

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireStaffPage(PERMISSIONS.ORDERS_VIEW);
  const can = (permission: PermissionKey) => hasPermission(user.permissions, permission);

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true, status: true } },
      items: { orderBy: { createdAt: "asc" } },
      payment: true,
      coupon: { select: { code: true } },
      shipments: { orderBy: { createdAt: "asc" }, include: { events: { orderBy: { createdAt: "asc" } } } },
      returns: { orderBy: { createdAt: "desc" }, include: { resolvedBy: { select: { name: true } } } },
    },
  });
  if (!order) notFound();

  const [webhookEvents, auditLogs] = await Promise.all([
    prisma.webhookEvent.findMany({ where: { orderNumber: order.orderNumber }, orderBy: { createdAt: "desc" }, take: 10 }),
    prisma.auditLog.findMany({ where: { entityType: "Order", entityId: order.id }, orderBy: { createdAt: "desc" }, take: 12 }),
  ]);

  const payment = order.payment;
  const isPaid = payment?.status === "PAID" || payment?.status === "PARTIAL_REFUNDED";
  const refundedSoFar = payment?.status === "PARTIAL_REFUNDED" ? (payment.refundAmount ?? 0) : 0;
  const remainingRefund = payment ? Math.max(0, payment.amount - refundedSoFar) : 0;

  const advanceOptions = ADVANCE.filter((option) => can(option.permission) && canTransition(order.status, option.target));
  const canShip = order.status === "PACKED" && can(PERMISSIONS.ORDERS_SHIP);
  const canTrack = order.status === "SHIPPED" && can(PERMISSIONS.ORDERS_SHIP);
  const canCancel = order.status === "PENDING_PAYMENT" && can(PERMISSIONS.ORDERS_CANCEL);
  const canRefund = isPaid && can(PERMISSIONS.ORDERS_REFUND);
  const hasAnyAction = advanceOptions.length > 0 || canShip || canTrack || canCancel || canRefund || (order.returns.length > 0 && can(PERMISSIONS.ORDERS_REFUND));

  return (
    <div>
      <Link href="/admin/orders" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Back to orders
      </Link>
      <PageHeader
        title={`Order ${order.orderNumber}`}
        description={`Placed ${formatDateTime(order.placedAt)} Â· Updated ${formatDateTime(order.updatedAt)}`}
        actions={
          <>
            <OrderStatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
            {payment && <PaymentStatusBadge status={payment.status} label={PAYMENT_STATUS_LABELS[payment.status as PaymentStatus]} />}
          </>
        }
      />

      {order.status === "CANCELLED" && payment?.status === "PAID" && (
        <Alert tone="danger" className="mb-5">
          Late payment alert: the order was cancelled before this payment settled. Issue a refund below, or contact the customer about re-fulfilment.
        </Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Package className="size-4 text-brand-500" aria-hidden /> Items
              </CardTitle>
            </CardHeader>
            <Table>
              <thead>
                <tr>
                  <Th>Product</Th>
                  <Th className="text-right">Unit price</Th>
                  <Th className="text-right">Cost</Th>
                  <Th className="text-right">Qty</Th>
                  <Th className="text-right">Line total</Th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((item) => (
                  <tr key={item.id}>
                    <Td>
                      <div className="flex items-center gap-3">
                        {item.productImage ? (
                          <img src={item.productImage} alt="" width={44} height={44} className="size-11 shrink-0 rounded-control border border-line bg-brand-50 object-cover" />
                        ) : (
                          <span className="size-11 shrink-0 rounded-control border border-dashed border-line bg-surface" />
                        )}
                        <div>
                          <Link href={`/admin/products/${item.productId}`} className="font-medium text-navy-900 hover:text-brand-600">
                            {item.productName}
                          </Link>
                          <p className="font-mono text-xs text-muted">{item.productSku}</p>
                        </div>
                      </div>
                    </Td>
                    <Td className="whitespace-nowrap text-right">{formatIDR(item.unitPrice)}</Td>
                    <Td className="whitespace-nowrap text-right text-xs text-muted">{formatIDR(item.purchasePrice)}</Td>
                    <Td className="text-right">{item.quantity}</Td>
                    <Td className="whitespace-nowrap text-right font-semibold">{formatIDR(item.lineTotal)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <CardContent className="border-t border-line">
              <dl className="ml-auto max-w-xs space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Subtotal</dt>
                  <dd>{formatIDR(order.subtotal)}</dd>
                </div>
                {order.discountTotal > 0 && (
                  <div className="flex justify-between text-success">
                    <dt>Coupon{order.couponCode ? ` ${order.couponCode}` : ""}</dt>
                    <dd>âˆ’{formatIDR(order.discountTotal)}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-muted">Tax</dt>
                  <dd>{formatIDR(order.taxTotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">
                    Shipping Â· {order.shippingMethodName}
                    {order.shippingEta ? ` (${order.shippingEta})` : ""}
                  </dt>
                  <dd>{formatIDR(order.shippingCost)}</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-2">
                  <dt className="font-semibold text-navy-900">Grand total</dt>
                  <dd className="font-heading text-base font-extrabold text-navy-900">{formatIDR(order.grandTotal)}</dd>
                </div>
                {payment && (
                  <div className="flex justify-between text-xs text-muted">
                    <dt>Paid / refunded</dt>
                    <dd>
                      {formatIDR(payment.paidAt ? payment.amount : 0)} / {formatIDR(payment.refundAmount ?? 0)}
                    </dd>
                  </div>
                )}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Truck className="size-4 text-brand-500" aria-hidden /> Shipments
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {order.shipments.length === 0 && <p className="text-sm text-muted">No shipment recorded yet. Shipment is created when the packed order is handed to a courier.</p>}
              {order.shipments.map((shipment) => (
                <div key={shipment.id} className="rounded-control border border-line p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-navy-900">
                        {shipment.courier ?? "Courier"} Â· {shipment.service ?? order.shippingMethodName}
                      </p>
                      <p className="text-xs text-muted">
                        Tracking: {shipment.trackingNumber ? <span className="font-mono text-navy-900">{shipment.trackingNumber}</span> : "not assigned"}
                        {shipment.weightGram ? ` Â· ${shipment.weightGram} item(s)` : ""}
                      </p>
                    </div>
                    <ShipmentStatusBadge status={shipment.status as ShipmentStatus} />
                  </div>
                  <ol className="mt-4 space-y-3 border-l border-line pl-5">
                    {shipment.events.map((event) => (
                      <li key={event.id} className="relative text-sm">
                        <span className="absolute -left-[26px] top-1.5 size-2.5 rounded-full border-2 border-white bg-brand-500" aria-hidden />
                        <p className="font-medium text-navy-900">{event.status.replace(/_/g, " ")}</p>
                        {event.note && <p className="text-xs text-ink/90">{event.note}</p>}
                        <p className="text-xs text-muted">
                          {formatDateTime(event.createdAt)}
                          {event.location ? ` Â· ${event.location}` : ""}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}

              {canShip && (
                <div className="rounded-control border border-brand-100 bg-brand-50/50 p-4">
                  <p className="mb-3 text-sm font-semibold text-navy-900">Record shipment</p>
                  <ActionForm action={shipOrderAction} submitLabel="Mark as shipped" pendingText="Saving..." buttonSize="sm" successText="Shipment recorded.">
                    <input type="hidden" name="orderId" value={order.id} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Courier" htmlFor="ship-courier">
                        <Input id="ship-courier" name="courier" required placeholder="JNE, SiCepat, Anteraja..." maxLength={60} />
                      </Field>
                      <Field label="Tracking number" htmlFor="ship-tracking">
                        <Input id="ship-tracking" name="trackingNumber" required placeholder="Tracking / AWB number" maxLength={80} />
                      </Field>
                      <Field label="First tracking note (optional)" htmlFor="ship-note" className="sm:col-span-2">
                        <Input id="ship-note" name="note" placeholder="Picked up from Jakarta warehouse" maxLength={200} />
                      </Field>
                    </div>
                  </ActionForm>
                </div>
              )}

              {canTrack && (
                <div className="rounded-control border border-line bg-surface/50 p-4">
                  <p className="mb-3 text-sm font-semibold text-navy-900">Add tracking update</p>
                  <ActionForm action={addShipmentEventAction} submitLabel="Add update" pendingText="Saving..." buttonSize="sm" successText="Tracking update added." resetOnSuccess>
                    <input type="hidden" name="orderId" value={order.id} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Status" htmlFor="event-status">
                        <Select id="event-status" name="status" defaultValue="IN_TRANSIT">
                          <option value="PICKED_UP">Picked up</option>
                          <option value="IN_TRANSIT">In transit</option>
                          <option value="DELIVERED">Delivered (completes delivery)</option>
                          <option value="RETURNED">Returned to sender</option>
                        </Select>
                      </Field>
                      <Field label="Location (optional)" htmlFor="event-location">
                        <Input id="event-location" name="location" placeholder="Jakarta hub" maxLength={80} />
                      </Field>
                      <Field label="Note" htmlFor="event-note" className="sm:col-span-2">
                        <Input id="event-note" name="note" required placeholder="Arrived at sorting facility" maxLength={200} />
                      </Field>
                    </div>
                  </ActionForm>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <RotateCcw className="size-4 text-brand-500" aria-hidden /> Return requests
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {order.returns.length === 0 && <p className="text-sm text-muted">The customer has not requested a return for this order.</p>}
              {order.returns.map((ret) => {
                const refundable = (ret.status === "REQUESTED" || ret.status === "APPROVED") && isPaid && can(PERMISSIONS.ORDERS_REFUND);
                const actionable = ret.status === "REQUESTED" && can(PERMISSIONS.ORDERS_REFUND);
                return (
                  <div key={ret.id} className="rounded-control border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <ReturnStatusBadge status={ret.status as ReturnStatus} />
                      <span className="text-xs text-muted">Requested {formatDateTime(ret.createdAt)}</span>
                    </div>
                    <p className="mt-2 text-sm text-ink/90">{ret.reason}</p>
                    {ret.adminNote && (
                      <p className="mt-2 text-xs text-muted">
                        Admin note{ret.resolvedBy ? ` (${ret.resolvedBy.name})` : ""}: {ret.adminNote}
                      </p>
                    )}
                    {ret.refundAmount != null && <p className="mt-1 text-xs font-medium text-success">Refunded {formatIDR(ret.refundAmount)}</p>}

                    {actionable && (
                      <div className="mt-3 border-t border-line pt-3">
                        <ActionForm action={resolveReturnAction} submitLabel="Save decision" pendingText="Saving..." buttonSize="sm">
                          <input type="hidden" name="returnId" value={ret.id} />
                          <div className="grid gap-3 sm:grid-cols-2">
                            <Field label="Decision" htmlFor={`decision-${ret.id}`}>
                              <Select id={`decision-${ret.id}`} name="decision" defaultValue="APPROVE">
                                <option value="APPROVE">Approve return</option>
                                <option value="REJECT">Reject return</option>
                                {refundable && <option value="REFUND">Approve and refund now</option>}
                              </Select>
                            </Field>
                            {refundable && (
                              <Field label="Refund amount (IDR)" htmlFor={`refund-${ret.id}`} hint={`Remaining paid amount: ${formatIDR(remainingRefund)}`}>
                                <Input id={`refund-${ret.id}`} name="refundAmount" type="number" min={1} max={remainingRefund} defaultValue={remainingRefund} />
                              </Field>
                            )}
                            <Field label="Note for the customer" htmlFor={`note-${ret.id}`} className="sm:col-span-2">
                              <Textarea id={`note-${ret.id}`} name="adminNote" rows={2} maxLength={300} placeholder="Explain the decision or next steps" />
                            </Field>
                          </div>
                        </ActionForm>
                      </div>
                    )}
                    {!actionable && refundable && (
                      <p className="mt-2 text-xs text-muted">Approved return. Use the refund action on the right to refund this order.</p>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard className="size-4 text-brand-500" aria-hidden /> Payment &amp; gateway events
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {payment ? (
                  <>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">Status</span>
                      <PaymentStatusBadge status={payment.status} label={PAYMENT_STATUS_LABELS[payment.status as PaymentStatus]} />
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">Provider</span>
                      <span>{payment.provider === "MOCK" ? "Mock simulator" : "Midtrans"}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">Amount</span>
                      <span className="font-semibold">{formatIDR(payment.amount)}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">Channel group</span>
                      <span>{payment.paymentChannel ?? "â€”"}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">Payment method</span>
                      <span>{payment.paymentType ? payment.paymentType.replace(/_/g, " ") : "â€”"}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">Provider order ID</span>
                      <span className="font-mono text-xs">{payment.providerOrderId ?? "â€”"}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">Transaction ID</span>
                      <span className="font-mono text-xs">{payment.transactionId ?? "â€”"}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">Paid at</span>
                      <span>{payment.paidAt ? formatDateTime(payment.paidAt) : "â€”"}</span>
                    </div>
                    {payment.refundAmount != null && (
                      <div className="flex justify-between gap-3">
                        <span className="text-muted">Refunded</span>
                        <span>
                          {formatIDR(payment.refundAmount)} {payment.refundedAt ? `on ${formatDateTime(payment.refundedAt)}` : ""}
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-muted">No payment record.</p>
                )}
                {webhookEvents.length > 0 && (
                  <div className="mt-4 border-t border-line pt-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Webhook log</p>
                    <ul className="space-y-2">
                      {webhookEvents.map((event) => (
                        <li key={event.id} className="rounded-control bg-surface px-3 py-2 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-navy-900">
                              {event.transactionStatus ?? "unknown"}
                              {event.statusCode ? ` (${event.statusCode})` : ""}
                            </span>
                            <Badge tone={!event.signatureValid ? "danger" : event.result === "paid" ? "success" : event.processed ? "neutral" : "warning"}>
                              {!event.signatureValid ? "Invalid signature" : (event.result ?? (event.processed ? "processed" : "pending"))}
                            </Badge>
                          </div>
                          <p className="mt-1 text-muted">
                            {formatDateTime(event.createdAt)} Â· gross {event.grossAmount ?? "â€”"}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <History className="size-4 text-brand-500" aria-hidden /> Order history
                </CardTitle>
              </CardHeader>
              <CardContent>
                {auditLogs.length === 0 ? (
                  <p className="text-sm text-muted">No audit entries recorded for this order.</p>
                ) : (
                  <ul className="space-y-3">
                    {auditLogs.map((log) => (
                      <li key={log.id} className="text-sm">
                        <p className="text-navy-900">{log.summary ?? log.action}</p>
                        <p className="text-xs text-muted">
                          {formatDateTime(log.createdAt)}
                          {log.actorEmail ? ` Â· ${log.actorEmail}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        <div className="space-y-6">
          {hasAnyAction && (
            <Card>
              <CardHeader>
                <CardTitle>Actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {advanceOptions.length > 0 && (
                  <div className="space-y-2">
                    {advanceOptions.map((option) => (
                      <ActionForm
                        key={option.target}
                        action={advanceOrderAction}
                        submitLabel={option.label}
                        pendingText="Updating..."
                        buttonSize="sm"
                        buttonVariant={option.target === "PROCESSING" ? "primary" : "outline"}
                        buttonClassName="w-full"
                        confirmMessage={`Move order ${order.orderNumber} to ${option.target.toLowerCase()}?`}
                      >
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="toStatus" value={option.target} />
                        <p className="text-xs text-muted">{option.hint}</p>
                      </ActionForm>
                    ))}
                  </div>
                )}

                {canCancel && (
                  <details className="rounded-control border border-line p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-danger">Cancel order</summary>
                    <div className="mt-3">
                      <ActionForm action={adminCancelOrderAction} submitLabel="Cancel order" pendingText="Cancelling..." buttonSize="sm" buttonVariant="danger" confirmMessage="Cancel this order and release reserved stock?">
                        <input type="hidden" name="orderId" value={order.id} />
                        <Field label="Reason" htmlFor="cancel-reason">
                          <Textarea id="cancel-reason" name="reason" required rows={2} maxLength={200} placeholder="Why is this order being cancelled?" />
                        </Field>
                      </ActionForm>
                    </div>
                  </details>
                )}

                {canRefund && (
                  <details className="rounded-control border border-line p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-danger">Refund payment</summary>
                    <div className="mt-3">
                      <ActionForm
                        action={adminRefundOrderAction}
                        submitLabel="Issue refund"
                        pendingText="Refunding..."
                        buttonSize="sm"
                        buttonVariant="danger"
                        confirmMessage={`Refund payment for ${order.orderNumber}? ${payment?.provider === "MIDTRANS" ? "This calls the Midtrans refund API." : "This is a mock payment."}`}
                      >
                        <input type="hidden" name="orderId" value={order.id} />
                        <Field label="Amount (IDR)" htmlFor="refund-amount" hint={`Remaining refundable: ${formatIDR(remainingRefund)}. Lower it for a partial refund.`}>
                          <Input id="refund-amount" name="amount" type="number" min={1} max={remainingRefund} defaultValue={remainingRefund} />
                        </Field>
                        <Field label="Reason" htmlFor="refund-reason">
                          <Textarea id="refund-reason" name="reason" required rows={2} maxLength={300} placeholder="Reason recorded in the audit log" />
                        </Field>
                      </ActionForm>
                    </div>
                  </details>
                )}
              </CardContent>
            </Card>
          )}
          {!hasAnyAction && (
            <Alert tone="info">Your role can view this order but cannot change its status, cancel it or issue refunds.</Alert>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="size-4 text-brand-500" aria-hidden /> Customer
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p className="font-semibold text-navy-900">{order.user.name}</p>
              <p className="text-muted">{order.user.email}</p>
              <p className="text-muted">{order.user.phone ?? "No phone on file"}</p>
              <div className="flex items-center gap-2 pt-1">
                <Badge tone={order.user.status === "ACTIVE" ? "success" : "danger"}>{order.user.status === "ACTIVE" ? "Active" : "Suspended"}</Badge>
                {can(PERMISSIONS.CUSTOMERS_VIEW) && (
                  <Link href={`/admin/customers/${order.user.id}`} className="text-xs font-medium text-brand-600 hover:underline">
                    View customer
                  </Link>
                )}
              </div>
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
              <p className="mt-3 text-xs text-muted">
                Method: <span className="font-medium text-navy-900">{order.shippingMethodName}</span>
                {order.shippingEta ? ` Â· ${order.shippingEta}` : ""}
              </p>
              {order.notes && (
                <p className="mt-3 rounded-control bg-surface px-3 py-2 text-xs text-muted">
                  <span className="font-semibold text-navy-900">Customer note:</span> {order.notes}
                </p>
              )}
              {order.cancelReason && (
                <p className="mt-3 rounded-control bg-danger-bg px-3 py-2 text-xs text-danger">
                  <span className="font-semibold">Cancellation:</span> {order.cancelReason}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Timestamps</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-1.5 text-xs">
                {[
                  ["Placed", order.placedAt],
                  ["Paid", order.paidAt],
                  ["Packed", order.packedAt],
                  ["Shipped", order.shippedAt],
                  ["Delivered", order.deliveredAt],
                  ["Completed", order.completedAt],
                  ["Cancelled", order.cancelledAt],
                  ["Payment due", order.expiresAt],
                ].map(([label, at]) => (
                  <div key={label as string} className="flex justify-between gap-3">
                    <dt className="text-muted">{label as string}</dt>
                    <dd className="text-right text-navy-900">{at ? formatDateTime(at as Date) : "â€”"}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
