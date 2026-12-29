import type { Metadata } from "next";
import { Plus, Tags } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { archiveBrandAction, saveBrandAction } from "@/app/actions/admin/catalog";
import { ActionButton } from "@/components/ui/action-button";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { Checkbox, Field, Input } from "@/components/ui/form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Brands" };

export default async function AdminBrandsPage() {
  await requireStaffPage(PERMISSIONS.BRANDS_MANAGE);
  const brands = await prisma.brand.findMany({
    where: { deletedAt: null },
    orderBy: { name: "asc" },
    include: { _count: { select: { products: { where: { deletedAt: null } } } } },
  });

  return (
    <div>
      <PageHeader title="Brands" description="Manufacturers and labels customers can filter products by." />

      <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plus className="size-4 text-brand-500" aria-hidden /> New brand
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={saveBrandAction} submitLabel="Create brand" pendingText="Creating..." resetOnSuccess successText="Brand created.">
              <Field label="Name" htmlFor="new-brand-name">
                <Input id="new-brand-name" name="name" required placeholder="Aurora" />
              </Field>
              <Field label="Description (optional)" htmlFor="new-brand-description">
                <Input id="new-brand-description" name="description" placeholder="Short brand line" />
              </Field>
              <Field label="Logo URL (optional)" htmlFor="new-brand-logo">
                <Input id="new-brand-logo" name="logoUrl" placeholder="/brands/... or https://..." />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox name="isActive" defaultChecked /> Visible in store
              </label>
            </ActionForm>
          </CardContent>
        </Card>

        <div>
          {brands.length === 0 ? (
            <EmptyState icon={<Tags className="size-8" aria-hidden />} title="No brands yet" description="Create your first brand on the left." />
          ) : (
            <ul className="space-y-3">
              {brands.map((brand) => (
                <li key={brand.id}>
                  <Card>
                    <CardContent className="p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          {brand.logoUrl ? (
                            <img src={brand.logoUrl} alt="" width={44} height={44} className="size-11 rounded-control border border-line bg-white object-contain p-1" />
                          ) : (
                            <span className="flex size-11 items-center justify-center rounded-control border border-dashed border-line bg-surface text-muted">
                              <Tags className="size-4" aria-hidden />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-navy-900">
                              {brand.name} <span className="ml-1 text-xs font-normal text-muted">/{brand.slug}</span>
                            </p>
                            <p className="text-xs text-muted">
                              {brand._count.products} product{brand._count.products === 1 ? "" : "s"}
                              {brand.description ? ` · ${brand.description}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={brand.isActive ? "success" : "neutral"}>{brand.isActive ? "Visible" : "Hidden"}</Badge>
                          <ActionButton
                            action={archiveBrandAction.bind(null, brand.id)}
                            variant="ghost"
                            size="sm"
                            confirmMessage={`Archive "${brand.name}"? Brands with products cannot be archived.`}
                          >
                            Archive
                          </ActionButton>
                        </div>
                      </div>
                      <details className="mt-3">
                        <summary className="cursor-pointer text-sm font-semibold text-brand-600">Edit brand</summary>
                        <div className="mt-3">
                          <ActionForm action={saveBrandAction} submitLabel="Save changes" buttonSize="sm" successText="Brand saved.">
                            <input type="hidden" name="id" value={brand.id} />
                            <div className="grid gap-3 sm:grid-cols-2">
                              <Field label="Name" htmlFor={`brand-name-${brand.id}`}>
                                <Input id={`brand-name-${brand.id}`} name="name" defaultValue={brand.name} required />
                              </Field>
                              <Field label="Logo URL" htmlFor={`brand-logo-${brand.id}`}>
                                <Input id={`brand-logo-${brand.id}`} name="logoUrl" defaultValue={brand.logoUrl ?? ""} />
                              </Field>
                              <Field label="Description" htmlFor={`brand-desc-${brand.id}`} className="sm:col-span-2">
                                <Input id={`brand-desc-${brand.id}`} name="description" defaultValue={brand.description ?? ""} />
                              </Field>
                            </div>
                            <label className="flex items-center gap-2 text-sm">
                              <Checkbox name="isActive" defaultChecked={brand.isActive} /> Visible in store
                            </label>
                          </ActionForm>
                        </div>
                      </details>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
