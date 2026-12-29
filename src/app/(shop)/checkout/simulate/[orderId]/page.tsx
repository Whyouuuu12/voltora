import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { resolvePaymentProvider } from "@/lib/midtrans";
import { formatDateTime, formatIDR } from "@/lib/utils";
import { Alert } from "@/components/ui/card";
import { MockPaymentPanel } from "@/components/shop/mock-payment-panel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Simulate payment" };

export default async function SimulatePaymentPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const user = await requireUser(`/checkout/simulate/${orderId}`);
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId: user.id },
    include: { payment: true, items: true },
  });
  if (!order) notFound();

  if (order.status !== "PENDING_PAYMENT") {
    redirect(`/account/orders/${order.id}`);
  }

  const provider = resolvePaymentProvider();
  if (provider !== "mock" || order.payment?.provider !== "MOCK") {
    return (
      <div className="container-page max-w-2xl py-12">
        <Alert tone="warning">
          The mock payment simulator is not active for this order.{" "}
          <Link href={`/account/orders/${order.id}`} className="font-semibold underline">
            Return to your order
          </Link>{" "}
          to continue payment through the configured gateway.
        </Alert>
      </div>
    );
  }

  return (
    <div className="container-page max-w-3xl py-8">
      <p className="text-xs font-semibold uppercase tracking-wide text-warning">Development simulator</p>
      <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Complete payment for order {order.orderNumber}</h1>
      <p className="mt-2 text-sm text-muted">
        Order placed {formatDateTime(order.placedAt)} · Payment deadline {formatDateTime(order.expiresAt)}
      </p>

      <div className="mt-6 rounded-card border border-line bg-white">
        <ul className="divide-y divide-line">
          {order.items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium text-navy-900">{item.productName}</span>
                <span className="text-xs text-muted">
                  {item.quantity} × {formatIDR(item.unitPrice)}
                </span>
              </span>
              <span className="font-medium">{formatIDR(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-2 border-t border-line px-5 py-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">Subtotal</dt>
            <dd>{formatIDR(order.subtotal)}</dd>
          </div>
          {order.discountTotal > 0 && (
            <div className="flex justify-between text-success">
              <dt>Coupon {order.couponCode}</dt>
              <dd>−{formatIDR(order.discountTotal)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-muted">Tax</dt>
            <dd>{formatIDR(order.taxTotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Shipping ({order.shippingMethodName})</dt>
            <dd>{formatIDR(order.shippingCost)}</dd>
          </div>
          <div className="flex justify-between border-t border-line pt-3">
            <dt className="font-semibold text-navy-900">Amount to pay</dt>
            <dd className="font-heading text-xl font-extrabold text-navy-900">{formatIDR(order.grandTotal)}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-6">
        <MockPaymentPanel orderId={order.id} expiresAt={order.expiresAt.toISOString()} orderNumber={order.orderNumber} />
      </div>

      <p className="mt-4 text-sm text-muted">
        Paid orders leave reserved stock deducted and move to processing. Failed or expired payments cancel the order and release the reserved
        stock automatically.
      </p>
    </div>
  );
}
