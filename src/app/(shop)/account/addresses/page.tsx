import type { Metadata } from "next";
import { MapPin, Plus } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createAddressAction, deleteAddressAction, setDefaultAddressAction, updateAddressAction } from "@/app/actions/account";
import { ActionButton } from "@/components/ui/action-button";
import { ActionForm } from "@/components/ui/action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from "@/components/ui/card";
import { Checkbox, Field, Input } from "@/components/ui/form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Addresses" };

function AddressFields({ address }: { address?: { label: string; recipientName: string; phone: string; line1: string; line2: string | null; city: string; province: string; postalCode: string } }) {
  const prefix = address ? `edit-${address.postalCode}-${address.line1.slice(0, 6).replace(/\W+/g, "")}` : "new";
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Label" htmlFor={`${prefix}-label`}>
        <Input id={`${prefix}-label`} name="label" defaultValue={address?.label ?? "Home"} required maxLength={30} />
      </Field>
      <Field label="Recipient name" htmlFor={`${prefix}-recipient`}>
        <Input id={`${prefix}-recipient`} name="recipientName" defaultValue={address?.recipientName} required maxLength={80} />
      </Field>
      <Field label="Phone" htmlFor={`${prefix}-phone`}>
        <Input id={`${prefix}-phone`} name="phone" defaultValue={address?.phone} required placeholder="+62 812-3456-7890" />
      </Field>
      <Field label="Postal code" htmlFor={`${prefix}-postal`}>
        <Input id={`${prefix}-postal`} name="postalCode" defaultValue={address?.postalCode} required inputMode="numeric" maxLength={5} />
      </Field>
      <Field label="Street address" htmlFor={`${prefix}-line1`} className="sm:col-span-2">
        <Input id={`${prefix}-line1`} name="line1" defaultValue={address?.line1} required maxLength={160} />
      </Field>
      <Field label="Address details (optional)" htmlFor={`${prefix}-line2`} className="sm:col-span-2">
        <Input id={`${prefix}-line2`} name="line2" defaultValue={address?.line2 ?? ""} maxLength={160} />
      </Field>
      <Field label="City" htmlFor={`${prefix}-city`}>
        <Input id={`${prefix}-city`} name="city" defaultValue={address?.city} required maxLength={60} />
      </Field>
      <Field label="Province" htmlFor={`${prefix}-province`}>
        <Input id={`${prefix}-province`} name="province" defaultValue={address?.province} required maxLength={60} />
      </Field>
    </div>
  );
}

export default async function AddressesPage() {
  const user = await requireUser("/account/addresses");
  const addresses = await prisma.address.findMany({ where: { userId: user.id, deletedAt: null }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Saved addresses</CardTitle>
            <CardDescription className="mt-1">Used at checkout. Up to 10 addresses can be saved.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {addresses.length === 0 ? (
            <EmptyState icon={<MapPin className="size-7" aria-hidden />} title="No saved addresses" description="Add an address below and it will be ready for your first checkout." className="py-8" />
          ) : (
            <ul className="space-y-4">
              {addresses.map((address) => (
                <li key={address.id} className="rounded-card border border-line p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="text-sm">
                      <p className="font-semibold text-navy-900">
                        {address.recipientName} · {address.label}
                        {address.isDefault && <span className="ml-2 rounded bg-navy-900 px-1.5 py-0.5 text-[11px] font-semibold text-white">Default</span>}
                      </p>
                      <p className="mt-1 text-muted">{address.phone}</p>
                      <p className="text-muted">
                        {address.line1}
                        {address.line2 ? `, ${address.line2}` : ""}
                      </p>
                      <p className="text-muted">
                        {address.city}, {address.province} {address.postalCode}, {address.country}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!address.isDefault && (
                        <ActionButton action={setDefaultAddressAction.bind(null, address.id)} variant="outline" size="sm">
                          Set as default
                        </ActionButton>
                      )}
                      <ActionButton action={deleteAddressAction.bind(null, address.id)} variant="ghost" size="sm" className="text-danger hover:bg-danger-bg" confirmMessage="Remove this address? Delivered orders keep their own copy.">
                        Delete
                      </ActionButton>
                    </div>
                  </div>
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm font-medium text-brand-600">Edit address</summary>
                    <div className="mt-3 border-t border-line pt-4">
                      <ActionForm action={updateAddressAction} submitLabel="Save address" pendingText="Saving..." buttonSize="sm">
                        <input type="hidden" name="id" value={address.id} />
                        <AddressFields address={address} />
                        <label className="flex items-center gap-2 text-sm text-ink">
                          <Checkbox name="isDefault" defaultChecked={address.isDefault} /> Use as my default address
                        </label>
                      </ActionForm>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Plus className="size-4 text-brand-500" aria-hidden /> Add a new address
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <ActionForm action={createAddressAction} submitLabel="Save address" pendingText="Saving..." resetOnSuccess>
            <AddressFields />
            <label className="flex items-center gap-2 text-sm text-ink">
              <Checkbox name="isDefault" /> Use as my default address
            </label>
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  );
}
