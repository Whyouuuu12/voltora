import type { Metadata } from "next";
import { CreditCard, Mail, ReceiptText, Store, Truck } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getSettings, effectiveExpiryMinutes } from "@/lib/settings";
import { resolvePaymentProvider } from "@/lib/midtrans";
import { isEmailConfigured } from "@/lib/email";
import { saveSettingsAction, saveShippingMethodAction } from "@/app/actions/admin/settings";
import { ActionForm } from "@/components/ui/action-form";
import { Alert, Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { formatIDR } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings" };

function ReadOnlyRows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid gap-2 text-sm sm:grid-cols-[200px_1fr]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd className="font-medium text-navy-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function AdminSettingsPage() {
  const user = await requireStaffPage(PERMISSIONS.SETTINGS_VIEW);
  const canManage = hasPermission(user.permissions, PERMISSIONS.SETTINGS_MANAGE);
  const [settings, shippingMethods] = await Promise.all([
    getSettings(),
    prisma.shippingMethod.findMany({ orderBy: [{ sortOrder: "asc" }, { cost: "asc" }] }),
  ]);
  const provider = resolvePaymentProvider();
  const providerLabel = provider === "midtrans" ? "Midtrans (Snap)" : provider === "mock" ? "Mock simulator" : "Not configured";
  const expiryMinutes = effectiveExpiryMinutes(settings);

  return (
    <div>
      <PageHeader title="Settings" description="Store profile, tax, payment, notifications and shipping methods." />
      {!canManage && <Alert tone="info" className="mb-5">Your role can view settings but not change them. Ask a super admin for changes.</Alert>}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Store className="size-4 text-brand-500" aria-hidden /> Store profile
            </CardTitle>
          </CardHeader>
          <CardContent>
            {canManage ? (
              <ActionForm action={saveSettingsAction} submitLabel="Save store profile" pendingText="Saving..." successText="Store profile saved.">
                <input type="hidden" name="section" value="store" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Store name" htmlFor="store-name">
                    <Input id="store-name" name="name" required defaultValue={settings.store.name} maxLength={80} />
                  </Field>
                  <Field label="Tagline" htmlFor="store-tagline">
                    <Input id="store-tagline" name="tagline" defaultValue={settings.store.tagline} maxLength={160} />
                  </Field>
                  <Field label="Support email" htmlFor="store-email">
                    <Input id="store-email" name="email" type="email" required defaultValue={settings.store.email} />
                  </Field>
                  <Field label="Support phone" htmlFor="store-phone">
                    <Input id="store-phone" name="phone" required defaultValue={settings.store.phone} maxLength={40} />
                  </Field>
                  <Field label="Address" htmlFor="store-address" className="sm:col-span-2">
                    <Textarea id="store-address" name="address" required rows={2} defaultValue={settings.store.address} maxLength={300} />
                  </Field>
                  <Field label="Logo URL (optional)" htmlFor="store-logo" className="sm:col-span-2" hint="Leave empty to use the text logo.">
                    <Input id="store-logo" name="logoUrl" defaultValue={settings.store.logoUrl} placeholder="/uploads/... or https://..." />
                  </Field>
                </div>
              </ActionForm>
            ) : (
              <ReadOnlyRows
                rows={[
                  ["Name", settings.store.name],
                  ["Tagline", settings.store.tagline],
                  ["Email", settings.store.email],
                  ["Phone", settings.store.phone],
                  ["Address", settings.store.address],
                ]}
              />
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ReceiptText className="size-4 text-brand-500" aria-hidden /> Tax
              </CardTitle>
            </CardHeader>
            <CardContent>
              {canManage ? (
                <ActionForm action={saveSettingsAction} submitLabel="Save tax settings" pendingText="Saving..." successText="Tax settings saved.">
                  <input type="hidden" name="section" value="tax" />
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Rate (%)" htmlFor="tax-rate">
                      <Input id="tax-rate" name="ratePercent" type="number" min={0} max={50} step={0.5} required defaultValue={settings.tax.ratePercent} />
                    </Field>
                    <Field label="Label" htmlFor="tax-label" hint="Shown on carts, checkout and invoices.">
                      <Input id="tax-label" name="label" required defaultValue={settings.tax.label} maxLength={20} />
                    </Field>
                    <label className="flex items-start gap-2 pt-6 text-sm">
                      <Checkbox name="enabled" defaultChecked={settings.tax.enabled} className="mt-0.5" /> Charge tax on orders
                    </label>
                  </div>
                </ActionForm>
              ) : (
                <ReadOnlyRows rows={[["Enabled", settings.tax.enabled ? "Yes" : "No"], ["Rate", `${settings.tax.ratePercent}%`], ["Label", settings.tax.label]]} />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="size-4 text-brand-500" aria-hidden /> Payments
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-control border border-line bg-surface/60 p-3 text-sm">
                <p className="font-semibold text-navy-900">Active gateway: {providerLabel}</p>
                <p className="mt-1 text-xs text-muted">
                  {provider === "midtrans"
                    ? "Midtrans Snap creates payment pages; webhooks are signature-verified and re-checked against the status API."
                    : provider === "mock"
                      ? "Development only. Mock payments let you simulate paid, failed and expired results from the order page. Mock mode is refused in production."
                      : "Set MIDTRANS_SERVER_KEY and NEXT_PUBLIC_MIDTRANS_CLIENT_KEY, or PAYMENT_PROVIDER=mock for local development, then restart the server."}
                </p>
                <p className="mt-1 text-xs text-muted">Persisted orders expire after {expiryMinutes} minutes (PAYMENT_EXPIRY_MINUTES env overrides this setting).</p>
              </div>
              {canManage && (
                <ActionForm action={saveSettingsAction} submitLabel="Save payment settings" pendingText="Saving..." successText="Payment settings saved.">
                  <input type="hidden" name="section" value="payment" />
                  <Field label="Payment expiry (minutes)" htmlFor="payment-expiry" hint="Between 5 and 1440 minutes. Orders are cancelled and stock released after this window if unpaid.">
                    <Input id="payment-expiry" name="expiryMinutes" type="number" min={5} max={1440} required defaultValue={settings.payment.expiryMinutes} />
                  </Field>
                  <Field label="Payment instructions shown at checkout" htmlFor="payment-instructions">
                    <Textarea id="payment-instructions" name="instructions" rows={3} required minLength={10} maxLength={1000} defaultValue={settings.payment.instructions} />
                  </Field>
                </ActionForm>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="size-4 text-brand-500" aria-hidden /> Notifications
              </CardTitle>
            </CardHeader>
            <CardContent>
              {canManage ? (
                <ActionForm action={saveSettingsAction} submitLabel="Save notification settings" pendingText="Saving..." successText="Notification settings saved.">
                  <input type="hidden" name="section" value="notifications" />
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox name="emailEnabled" defaultChecked={settings.notifications.emailEnabled} className="mt-0.5" />
                    <span>
                      <span className="font-medium text-navy-900">Send email notifications</span>
                      <span className="block text-xs text-muted">
                        Order confirmations, payment receipts, shipping updates and refund notices are emailed when SMTP is configured. In-app notifications are always created.
                        {isEmailConfigured() ? " SMTP is configured." : " SMTP is not configured, so emails are skipped and logged."}
                      </span>
                    </span>
                  </label>
                </ActionForm>
              ) : (
                <ReadOnlyRows rows={[["Email notifications", settings.notifications.emailEnabled ? "Enabled" : "Disabled"], ["SMTP", isEmailConfigured() ? "Configured" : "Not configured"]]} />
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Truck className="size-4 text-brand-500" aria-hidden /> Shipping methods
            </CardTitle>
            <p className="mt-0.5 text-sm text-muted">Active methods appear at checkout with their cost and estimated delivery time.</p>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {shippingMethods.length === 0 && <p className="text-sm text-muted">No shipping methods configured. Add one so customers can check out.</p>}
          <ul className="space-y-3">
            {shippingMethods.map((method) => (
              <li key={method.id} className="rounded-control border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-navy-900">
                      {method.name} <span className="font-mono text-xs font-normal text-muted">({method.code})</span>
                    </p>
                    <p className="text-xs text-muted">
                      {formatIDR(method.cost)} · {method.etaMinDays === method.etaMaxDays ? `${method.etaMinDays} day(s)` : `${method.etaMinDays}–${method.etaMaxDays} days`} ·{" "}
                      {method.isActive ? "Active" : "Inactive"}
                      {method.description ? ` · ${method.description}` : ""}
                    </p>
                  </div>
                </div>
                {canManage && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm font-semibold text-brand-600">Edit method</summary>
                    <div className="mt-3">
                      <ActionForm action={saveShippingMethodAction} submitLabel="Save method" buttonSize="sm" successText="Shipping method saved.">
                        <input type="hidden" name="id" value={method.id} />
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <Field label="Code" htmlFor={`sm-code-${method.id}`}>
                            <Input id={`sm-code-${method.id}`} name="code" required defaultValue={method.code} className="font-mono uppercase" />
                          </Field>
                          <Field label="Name" htmlFor={`sm-name-${method.id}`}>
                            <Input id={`sm-name-${method.id}`} name="name" required defaultValue={method.name} />
                          </Field>
                          <Field label="Cost (IDR)" htmlFor={`sm-cost-${method.id}`}>
                            <Input id={`sm-cost-${method.id}`} name="cost" type="number" min={0} step={1000} required defaultValue={method.cost} />
                          </Field>
                          <Field label="Sort order" htmlFor={`sm-sort-${method.id}`}>
                            <Input id={`sm-sort-${method.id}`} name="sortOrder" type="number" min={0} required defaultValue={method.sortOrder} />
                          </Field>
                          <Field label="ETA min (days)" htmlFor={`sm-min-${method.id}`}>
                            <Input id={`sm-min-${method.id}`} name="etaMinDays" type="number" min={0} max={60} required defaultValue={method.etaMinDays} />
                          </Field>
                          <Field label="ETA max (days)" htmlFor={`sm-max-${method.id}`}>
                            <Input id={`sm-max-${method.id}`} name="etaMaxDays" type="number" min={0} max={90} required defaultValue={method.etaMaxDays} />
                          </Field>
                          <Field label="Description" htmlFor={`sm-desc-${method.id}`} className="sm:col-span-2">
                            <Input id={`sm-desc-${method.id}`} name="description" defaultValue={method.description ?? ""} />
                          </Field>
                        </div>
                        <label className="flex items-center gap-2 text-sm">
                          <Checkbox name="isActive" defaultChecked={method.isActive} /> Available at checkout
                        </label>
                      </ActionForm>
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>

          {canManage && (
            <details className="rounded-control border border-dashed border-line p-4">
              <summary className="cursor-pointer text-sm font-semibold text-brand-600">Add shipping method</summary>
              <div className="mt-3">
                <ActionForm action={saveShippingMethodAction} submitLabel="Create method" buttonSize="sm" successText="Shipping method created." resetOnSuccess>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Field label="Code" htmlFor="new-sm-code" hint="Uppercase, unique">
                      <Input id="new-sm-code" name="code" required placeholder="CARGO" className="font-mono uppercase" />
                    </Field>
                    <Field label="Name" htmlFor="new-sm-name">
                      <Input id="new-sm-name" name="name" required placeholder="Cargo" />
                    </Field>
                    <Field label="Cost (IDR)" htmlFor="new-sm-cost">
                      <Input id="new-sm-cost" name="cost" type="number" min={0} step={1000} required defaultValue={0} />
                    </Field>
                    <Field label="Sort order" htmlFor="new-sm-sort">
                      <Input id="new-sm-sort" name="sortOrder" type="number" min={0} required defaultValue={10} />
                    </Field>
                    <Field label="ETA min (days)" htmlFor="new-sm-min">
                      <Input id="new-sm-min" name="etaMinDays" type="number" min={0} max={60} required defaultValue={2} />
                    </Field>
                    <Field label="ETA max (days)" htmlFor="new-sm-max">
                      <Input id="new-sm-max" name="etaMaxDays" type="number" min={0} max={90} required defaultValue={5} />
                    </Field>
                    <Field label="Description" htmlFor="new-sm-desc" className="sm:col-span-2">
                      <Input id="new-sm-desc" name="description" placeholder="For bulky or heavy items" />
                    </Field>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox name="isActive" defaultChecked /> Available at checkout
                  </label>
                </ActionForm>
              </div>
            </details>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
