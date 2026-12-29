import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { getCurrentCart } from "@/lib/cart";
import { resolvePaymentProvider } from "@/lib/midtrans";
import { getActiveShippingMethods } from "@/lib/shipping";
import { getSettings } from "@/lib/settings";
import { Alert } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckoutClient } from "@/components/shop/checkout-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const user = await requireUser("/checkout");
  const [cart, addresses, methods, settings] = await Promise.all([
    getCurrentCart(),
    prisma.address.findMany({ where: { userId: user.id, deletedAt: null }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] }),
    getActiveShippingMethods(),
    getSettings(),
  ]);

  if (cart.items.length === 0) redirect("/cart");

  const provider = resolvePaymentProvider();
  const paymentReady = provider !== "unconfigured";

  return (
    <div className="container-page py-8">
      <h1 className="mb-6 text-2xl font-bold sm:text-3xl">Checkout</h1>
      {cart.hasIssues && (
        <Alert tone="warning" className="mb-6">
          Some items in your cart are unavailable or exceed available stock.{" "}
          <Link href="/cart" className="font-semibold underline">
            Review your cart
          </Link>{" "}
          before placing the order.
        </Alert>
      )}
      <CheckoutClient
        addresses={addresses.map((a) => ({
          id: a.id,
          label: a.label,
          recipientName: a.recipientName,
          phone: a.phone,
          line1: a.line1,
          line2: a.line2,
          city: a.city,
          province: a.province,
          postalCode: a.postalCode,
          isDefault: a.isDefault,
        }))}
        shippingMethods={methods}
        items={cart.items.filter((l) => l.purchasable).map((l) => ({ id: l.id, name: l.name, slug: l.slug, imageUrl: l.imageUrl, unitPrice: l.unitPrice, quantity: l.quantity, lineTotal: l.lineTotal }))}
        subtotal={cart.subtotal}
        discount={cart.couponDiscount}
        couponCode={cart.couponCode}
        taxEnabled={settings.tax.enabled}
        taxRatePercent={settings.tax.ratePercent}
        taxLabel={settings.tax.label}
        paymentReady={paymentReady}
        providerLabel={provider === "midtrans" ? "Midtrans (online)" : provider === "mock" ? "Local mock simulator (development only)" : "Not configured"}
        hasIssues={cart.hasIssues}
      />
      {cart.hasIssues && (
        <div className="mt-4">
          <Button asChild variant="outline">
            <Link href="/cart">Back to cart</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
