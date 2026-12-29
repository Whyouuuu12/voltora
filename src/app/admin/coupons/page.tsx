import type { Metadata } from "next";
import { TicketPercent } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { toggleCouponAction, saveCouponAction } from "@/app/actions/admin/coupons";
import { formatDate, formatIDR } from "@/lib/utils";
import { ActionButton } from "@/components/ui/action-button";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Coupons" };

function toLocalInput(date: Date | null): string {
  if (!date) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function couponState(coupon: { isActive: boolean; startsAt: Date | null; expiresAt: Date | null; usageLimit: number | null; usedCount: number }, now: Date) {
  if (coupon.usedCount >= (coupon.usageLimit ?? Number.MAX_SAFE_INTEGER)) return { label: "Used up", tone: "neutral" as const };
  if (!coupon.isActive) return { label: "Inactive", tone: "neutral" as const };
  if (coupon.startsAt && coupon.startsAt > now) return { label: "Scheduled", tone: "info" as const };
  if (coupon.expiresAt && coupon.expiresAt <= now) return { label: "Expired", tone: "warning" as const };
  return { label: "Active", tone: "success" as const };
}

function CouponFields({ coupon }: { coupon?: { code: string; description: string | null; type: string; value: number; minPurchase: number; maxDiscount: number | null; startsAt: Date | null; expiresAt: Date | null; usageLimit: number | null; usageLimitPerUser: number; isActive: boolean } }) {
  const idSuffix = coupon ? `-${coupon.code}` : "-new";
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Code" htmlFor={`code${idSuffix}`} hint="Customers enter this at cart and checkout. Stored uppercase.">
          <Input id={`code${idSuffix}`} name="code" required defaultValue={coupon?.code ?? ""} placeholder="HEMAT10" maxLength={24} className="font-mono uppercase" />
        </Field>
        <Field label="Description (internal)" htmlFor={`desc${idSuffix}`}>
          <Input id={`desc${idSuffix}`} name="description" defaultValue={coupon?.description ?? ""} placeholder="10% off electronics, max Rp 200.000" maxLength={160} />
        </Field>
        <Field label="Discount type" htmlFor={`type${idSuffix}`}>
          <Select id={`type${idSuffix}`} name="type" defaultValue={coupon?.type ?? "PERCENTAGE"}>
            <option value="PERCENTAGE">Percentage</option>
            <option value="FIXED">Fixed amount (IDR)</option>
          </Select>
        </Field>
        <Field label="Value" htmlFor={`value${idSuffix}`} hint="Percentage (1-100) or amount in rupiah.">
          <Input id={`value${idSuffix}`} name="value" type="number" min={1} required defaultValue={coupon?.value ?? ""} placeholder="10" />
        </Field>
        <Field label="Minimum purchase (IDR)" htmlFor={`min${idSuffix}`}>
          <Input id={`min${idSuffix}`} name="minPurchase" type="number" min={0} step={1000} defaultValue={coupon?.minPurchase ?? 0} />
        </Field>
        <Field label="Max discount for percentage (IDR)" htmlFor={`max${idSuffix}`} hint="Leave empty for no cap.">
          <Input id={`max${idSuffix}`} name="maxDiscount" type="number" min={0} step={1000} defaultValue={coupon?.maxDiscount ?? ""} placeholder="No cap" />
        </Field>
        <Field label="Starts at (WIB, optional)" htmlFor={`start${idSuffix}`}>
          <Input id={`start${idSuffix}`} name="startsAt" type="datetime-local" defaultValue={toLocalInput(coupon?.startsAt ?? null)} />
        </Field>
        <Field label="Expires at (WIB, optional)" htmlFor={`end${idSuffix}`}>
          <Input id={`end${idSuffix}`} name="expiresAt" type="datetime-local" defaultValue={toLocalInput(coupon?.expiresAt ?? null)} />
        </Field>
        <Field label="Total usage limit" htmlFor={`limit${idSuffix}`} hint="Empty means unlimited.">
          <Input id={`limit${idSuffix}`} name="usageLimit" type="number" min={1} defaultValue={coupon?.usageLimit ?? ""} placeholder="Unlimited" />
        </Field>
        <Field label="Uses per customer" htmlFor={`perUser${idSuffix}`}>
          <Input id={`perUser${idSuffix}`} name="usageLimitPerUser" type="number" min={1} required defaultValue={coupon?.usageLimitPerUser ?? 1} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox name="isActive" defaultChecked={coupon?.isActive ?? true} /> Active
      </label>
    </>
  );
}

export default async function AdminCouponsPage() {
  const user = await requireStaffPage(PERMISSIONS.COUPONS_VIEW);
  const canManage = hasPermission(user.permissions, PERMISSIONS.COUPONS_MANAGE);
  const now = new Date();
  const coupons = await prisma.coupon.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { usages: true } } },
  });

  return (
    <div>
      <PageHeader title="Coupons" description="Discount codes customers can apply in the cart. Usage limits are enforced atomically at checkout." />

      {canManage && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Create coupon</CardTitle>
          </CardHeader>
          <CardContent>
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-brand-600">New coupon form</summary>
              <div className="mt-4">
                <ActionForm action={saveCouponAction} submitLabel="Create coupon" pendingText="Creating..." resetOnSuccess successText="Coupon created.">
                  <CouponFields />
                </ActionForm>
              </div>
            </details>
          </CardContent>
        </Card>
      )}

      {coupons.length === 0 ? (
        <EmptyState icon={<TicketPercent className="size-8" aria-hidden />} title="No coupons yet" description="Create a discount code to run a promotion." />
      ) : (
        <ul className="space-y-3">
          {coupons.map((coupon) => {
            const state = couponState(coupon, now);
            const discountLabel = coupon.type === "PERCENTAGE" ? `${coupon.value}% off${coupon.maxDiscount ? ` up to ${formatIDR(coupon.maxDiscount)}` : ""}` : `${formatIDR(coupon.value)} off`;
            return (
              <li key={coupon.id}>
                <Card>
                  <CardContent className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-control bg-navy-900 px-2 py-1 font-mono text-sm font-bold tracking-wide text-white">{coupon.code}</span>
                          <Badge tone={state.tone}>{state.label}</Badge>
                        </div>
                        <p className="mt-2 text-sm font-medium text-navy-900">{discountLabel}</p>
                        {coupon.description && <p className="text-xs text-muted">{coupon.description}</p>}
                        <p className="mt-1 text-xs text-muted">
                          Min purchase {formatIDR(coupon.minPurchase)} · {coupon.usedCount}
                          {coupon.usageLimit != null ? ` / ${coupon.usageLimit}` : ""} used · {coupon.usageLimitPerUser} per customer
                          {coupon.startsAt ? ` · starts ${formatDate(coupon.startsAt)}` : ""}
                          {coupon.expiresAt ? ` · expires ${formatDate(coupon.expiresAt)}` : ""}
                        </p>
                      </div>
                      {canManage && (
                        <ActionButton action={toggleCouponAction.bind(null, coupon.id)} variant="outline" size="sm">
                          {coupon.isActive ? "Deactivate" : "Activate"}
                        </ActionButton>
                      )}
                    </div>
                    {canManage && (
                      <details className="mt-3">
                        <summary className="cursor-pointer text-sm font-semibold text-brand-600">Edit coupon</summary>
                        <div className="mt-3">
                          <ActionForm action={saveCouponAction} submitLabel="Save changes" buttonSize="sm" successText="Coupon saved.">
                            <input type="hidden" name="id" value={coupon.id} />
                            <CouponFields coupon={coupon} />
                          </ActionForm>
                        </div>
                      </details>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
