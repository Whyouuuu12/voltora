"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MapPin, Plus } from "lucide-react";
import { createAddressAction } from "@/app/actions/account";
import { placeOrderAction } from "@/app/actions/checkout";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";
import { PAYMENT_CHANNEL_GROUPS, type PaymentChannelGroup } from "@/lib/types";
import { formatIDR } from "@/lib/utils";

interface AddressView {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  province: string;
  postalCode: string;
  isDefault: boolean;
}

interface MethodView {
  code: string;
  name: string;
  description: string | null;
  cost: number;
  etaMinDays: number;
  etaMaxDays: number;
}

interface CartLineView {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export function CheckoutClient({
  addresses,
  shippingMethods,
  items,
  subtotal,
  discount,
  couponCode,
  taxEnabled,
  taxRatePercent,
  taxLabel,
  paymentReady,
  providerLabel,
  hasIssues,
}: {
  addresses: AddressView[];
  shippingMethods: MethodView[];
  items: CartLineView[];
  subtotal: number;
  discount: number;
  couponCode: string | null;
  taxEnabled: boolean;
  taxRatePercent: number;
  taxLabel: string;
  paymentReady: boolean;
  providerLabel: string;
  hasIssues: boolean;
}) {
  const router = useRouter();
  const defaultAddress = addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? "";
  const [addressId, setAddressId] = useState(defaultAddress);
  const [methodCode, setMethodCode] = useState(shippingMethods[0]?.code ?? "");
  const [channel, setChannel] = useState<PaymentChannelGroup>("ALL");
  const [notes, setNotes] = useState("");
  const [showAddressForm, setShowAddressForm] = useState(addresses.length === 0);
  const [pending, startTransition] = useTransition();

  const method = useMemo(() => shippingMethods.find((m) => m.code === methodCode), [shippingMethods, methodCode]);
  const shippingCost = method?.cost ?? 0;
  const taxable = Math.max(0, subtotal - discount);
  const tax = taxEnabled ? Math.round((taxable * taxRatePercent) / 100) : 0;
  const grandTotal = taxable + tax + shippingCost;

  const submit = () => {
    if (!addressId) {
      toast.error("Select a shipping address first.");
      return;
    }
    if (!methodCode) {
      toast.error("Select a delivery method first.");
      return;
    }
    startTransition(async () => {
      const result = await placeOrderAction({ addressId, shippingMethodCode: methodCode, paymentChannel: channel, notes: notes.trim() || undefined });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const url = result.data.redirectUrl;
      if (/^https?:\/\//i.test(url)) {
        window.location.assign(url);
      } else {
        router.push(url);
      }
    });
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="size-4 text-brand-500" aria-hidden /> 1. Shipping address
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {addresses.length === 0 && !showAddressForm && (
              <p className="text-sm text-muted">No saved addresses yet. Add one to continue.</p>
            )}
            {addresses.map((address) => (
              <label
                key={address.id}
                className={`flex cursor-pointer items-start gap-3 rounded-control border p-3 text-sm transition-colors ${
                  addressId === address.id ? "border-brand-500 bg-brand-50" : "border-line hover:border-navy-900/30"
                }`}
              >
                <input
                  type="radio"
                  name="addressId"
                  value={address.id}
                  checked={addressId === address.id}
                  onChange={() => setAddressId(address.id)}
                  className="mt-1 accent-brand-500"
                />
                <span>
                  <span className="font-semibold text-navy-900">
                    {address.recipientName} · {address.label}
                  </span>
                  {address.isDefault && <span className="ml-2 rounded bg-navy-900 px-1.5 py-0.5 text-[11px] font-semibold text-white">Default</span>}
                  <span className="mt-1 block text-muted">{address.phone}</span>
                  <span className="block text-muted">
                    {address.line1}
                    {address.line2 ? `, ${address.line2}` : ""}, {address.city}, {address.province} {address.postalCode}
                  </span>
                </span>
              </label>
            ))}
            {!showAddressForm ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setShowAddressForm(true)}>
                <Plus aria-hidden /> Add a new address
              </Button>
            ) : (
              <div className="rounded-control border border-line bg-surface p-4">
                <p className="mb-3 text-sm font-semibold text-navy-900">New address</p>
                <ActionForm action={createAddressAction} submitLabel="Save address" pendingText="Saving..." buttonSize="sm" resetOnSuccess successText="Address saved.">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Label" htmlFor="new-label">
                      <Input id="new-label" name="label" defaultValue="Home" required maxLength={30} />
                    </Field>
                    <Field label="Recipient name" htmlFor="new-recipient">
                      <Input id="new-recipient" name="recipientName" required maxLength={80} />
                    </Field>
                    <Field label="Phone" htmlFor="new-phone">
                      <Input id="new-phone" name="phone" required placeholder="+62 812-3456-7890" />
                    </Field>
                    <Field label="Postal code" htmlFor="new-postal">
                      <Input id="new-postal" name="postalCode" required inputMode="numeric" maxLength={5} placeholder="12190" />
                    </Field>
                    <Field label="Street address" htmlFor="new-line1" className="sm:col-span-2">
                      <Input id="new-line1" name="line1" required maxLength={160} placeholder="Street, building, house number" />
                    </Field>
                    <Field label="Address details (optional)" htmlFor="new-line2" className="sm:col-span-2">
                      <Input id="new-line2" name="line2" maxLength={160} placeholder="RT/RW, floor, unit" />
                    </Field>
                    <Field label="City" htmlFor="new-city">
                      <Input id="new-city" name="city" required maxLength={60} />
                    </Field>
                    <Field label="Province" htmlFor="new-province">
                      <Input id="new-province" name="province" required maxLength={60} />
                    </Field>
                  </div>
                  <label className="flex items-center gap-2 text-sm text-ink">
                    <Checkbox name="isDefault" /> Use as my default address
                  </label>
                </ActionForm>
                {addresses.length > 0 && (
                  <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setShowAddressForm(false)}>
                    Close
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>2. Delivery method</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {shippingMethods.map((m) => (
              <label
                key={m.code}
                className={`flex cursor-pointer items-start justify-between gap-4 rounded-control border p-3 text-sm transition-colors ${
                  methodCode === m.code ? "border-brand-500 bg-brand-50" : "border-line hover:border-navy-900/30"
                }`}
              >
                <span className="flex items-start gap-3">
                  <input type="radio" name="shippingMethod" value={m.code} checked={methodCode === m.code} onChange={() => setMethodCode(m.code)} className="mt-1 accent-brand-500" />
                  <span>
                    <span className="block font-semibold text-navy-900">{m.name}</span>
                    <span className="block text-xs text-muted">
                      {m.etaMinDays === m.etaMaxDays ? `${m.etaMinDays} day` : `${m.etaMinDays} to ${m.etaMaxDays} days`}
                    </span>
                    {m.description && <span className="mt-0.5 block text-xs text-muted">{m.description}</span>}
                  </span>
                </span>
                <span className="shrink-0 font-semibold text-navy-900">{formatIDR(m.cost)}</span>
              </label>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>3. Payment method</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <p className="text-xs text-muted">Payment provider: {providerLabel}</p>
            {PAYMENT_CHANNEL_GROUPS.map((group) => (
              <label
                key={group.value}
                className={`flex cursor-pointer items-start gap-3 rounded-control border p-3 text-sm transition-colors ${
                  channel === group.value ? "border-brand-500 bg-brand-50" : "border-line hover:border-navy-900/30"
                }`}
              >
                <input type="radio" name="paymentChannel" value={group.value} checked={channel === group.value} onChange={() => setChannel(group.value)} className="mt-1 accent-brand-500" />
                <span>
                  <span className="block font-semibold text-navy-900">{group.label}</span>
                  <span className="block text-xs text-muted">{group.hint}</span>
                </span>
              </label>
            ))}
            <Field label="Order notes (optional)" htmlFor="checkout-notes">
              <Textarea id="checkout-notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500} placeholder="Delivery instructions or anything we should know" rows={3} />
            </Field>
            {!paymentReady && (
              <p role="alert" className="rounded-control bg-warning-bg px-3 py-2 text-sm text-warning">
                Online payments are not configured for this environment yet, so orders cannot be placed right now.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <div>
        <Card className="lg:sticky lg:top-24">
          <CardHeader>
            <CardTitle>Order summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="space-y-3">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 text-sm">
                  {item.imageUrl ? (
                    <img src={item.imageUrl} alt="" width={48} height={48} className="size-12 rounded-control border border-line bg-brand-50 object-cover" />
                  ) : (
                    <span className="size-12 rounded-control border border-line bg-surface" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-medium text-navy-900">{item.name}</span>
                    <span className="text-xs text-muted">
                      {item.quantity} × {formatIDR(item.unitPrice)}
                    </span>
                  </span>
                  <span className="font-medium">{formatIDR(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-2 border-t border-line pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Subtotal</dt>
                <dd>{formatIDR(subtotal)}</dd>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-success">
                  <dt>Coupon {couponCode}</dt>
                  <dd>−{formatIDR(discount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted">{taxLabel} {taxRatePercent}%</dt>
                <dd>{formatIDR(tax)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Shipping ({method?.name ?? "select a method"})</dt>
                <dd>{formatIDR(shippingCost)}</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-3">
                <dt className="font-semibold text-navy-900">Total</dt>
                <dd className="font-heading text-xl font-extrabold text-navy-900">{formatIDR(grandTotal)}</dd>
              </div>
            </dl>
            {hasIssues && (
              <p className="rounded-control bg-warning-bg px-3 py-2 text-sm text-warning">
                Fix the unavailable items in your{" "}
                <a href="/cart" className="font-semibold underline">
                  cart
                </a>{" "}
                to place this order.
              </p>
            )}
            <Button type="button" size="lg" className="w-full" onClick={submit} disabled={pending || !paymentReady || !addressId || !methodCode || hasIssues}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {pending ? "Placing order..." : `Place order · ${formatIDR(grandTotal)}`}
            </Button>
            <p className="text-xs text-muted">
              By placing this order you agree to the Voltora terms of service. You will be taken to the payment page to complete payment
              before the payment deadline.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
