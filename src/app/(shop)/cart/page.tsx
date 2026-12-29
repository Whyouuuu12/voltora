import type { Metadata } from "next";
import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { getCurrentCart } from "@/lib/cart";
import { getSettings } from "@/lib/settings";
import { formatIDR } from "@/lib/utils";
import { applyCouponAction, removeCouponAction } from "@/app/actions/cart";
import { ActionButton } from "@/components/ui/action-button";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, EmptyState } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { CartItems } from "@/components/shop/cart-items";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Your cart" };

export default async function CartPage() {
  const [cart, settings] = await Promise.all([getCurrentCart(), getSettings()]);
  if (cart.items.length === 0) {
    return (
      <div className="container-page py-12">
        <h1 className="mb-6 text-2xl font-bold sm:text-3xl">Your cart</h1>
        <EmptyState
          icon={<ShoppingCart className="size-8" aria-hidden />}
          title="Your cart is empty"
          description="Browse the catalog and add something you like. Your cart is saved for 30 days on this device."
          action={
            <Button asChild>
              <Link href="/products">Start shopping</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const taxable = Math.max(0, cart.subtotal - cart.couponDiscount);
  const tax = settings.tax.enabled ? Math.round((taxable * settings.tax.ratePercent) / 100) : 0;
  const estimatedTotal = taxable + tax;

  return (
    <div className="container-page py-8">
      <h1 className="mb-6 text-2xl font-bold sm:text-3xl">Your cart</h1>
      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div>
          <CartItems items={cart.items.map(({ id, productId, slug, name, imageUrl, unitPrice, quantity, lineTotal, available, purchasable, issue }) => ({ id, productId, slug, name, imageUrl, unitPrice, quantity, lineTotal, available, purchasable, issue }))} />
          <p className="mt-3 text-xs text-muted">Product images are sample illustrations.</p>
          <Button asChild variant="ghost" className="mt-3 px-0">
            <Link href="/products">← Continue shopping</Link>
          </Button>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Order summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-muted">Subtotal ({cart.totalItems} item{cart.totalItems === 1 ? "" : "s"})</span>
              <span className="font-medium">{formatIDR(cart.subtotal)}</span>
            </div>
            {cart.couponDiscount > 0 && (
              <div className="flex justify-between text-sm text-success">
                <span>Coupon {cart.couponCode}</span>
                <span className="font-medium">−{formatIDR(cart.couponDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm">
              <span className="text-muted">{settings.tax.label} {settings.tax.ratePercent}%</span>
              <span className="font-medium">{formatIDR(tax)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted">Shipping</span>
              <span className="text-muted">Calculated at checkout</span>
            </div>
            <div className="flex justify-between border-t border-line pt-3">
              <span className="font-semibold text-navy-900">Estimated total</span>
              <span className="font-heading text-lg font-extrabold text-navy-900">{formatIDR(estimatedTotal)}</span>
            </div>

            <div className="border-t border-line pt-4">
              {cart.couponCode ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-medium text-navy-900">
                      <Badge tone="info">{cart.couponCode}</Badge> applied
                    </span>
                    <ActionButton action={removeCouponAction} variant="ghost" size="sm">
                      Remove
                    </ActionButton>
                  </div>
                  {cart.couponError && (
                    <p role="alert" className="text-xs font-medium text-warning">
                      {cart.couponError}. The coupon will not be applied at checkout.
                    </p>
                  )}
                </div>
              ) : (
                <ActionForm action={applyCouponAction} submitLabel="Apply coupon" pendingText="Checking..." buttonVariant="outline" buttonSize="sm" className="space-y-2" successText="Coupon applied.">
                  <label htmlFor="coupon-code" className="block text-sm font-medium text-navy-900">
                    Coupon code
                  </label>
                  <div className="flex gap-2">
                    <Input id="coupon-code" name="code" placeholder="e.g. HEMAT10" autoComplete="off" maxLength={32} />
                  </div>
                </ActionForm>
              )}
            </div>

            {cart.hasIssues ? (
              <p className="rounded-control bg-warning-bg px-3 py-2 text-sm text-warning">
                Some items need attention before you can check out. Update the quantities or remove the items marked above.
              </p>
            ) : (
              <Button asChild size="lg" className="w-full">
                <Link href="/checkout">Proceed to checkout</Link>
              </Button>
            )}
            <p className="text-xs text-muted">You will sign in or create an account at checkout if you have not already.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
