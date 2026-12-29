import type { Metadata } from "next";
import { FolderTree, Plus } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { archiveCategoryAction, saveCategoryAction } from "@/app/actions/admin/catalog";
import { ActionButton } from "@/components/ui/action-button";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Categories" };

export default async function AdminCategoriesPage() {
  await requireStaffPage(PERMISSIONS.CATEGORIES_MANAGE);
  const categories = await prisma.category.findMany({
    where: { deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { products: { where: { deletedAt: null } } } } },
  });

  return (
    <div>
      <PageHeader title="Categories" description="Group products so customers can browse the catalog by type." />

      <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plus className="size-4 text-brand-500" aria-hidden /> New category
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={saveCategoryAction} submitLabel="Create category" pendingText="Creating..." resetOnSuccess successText="Category created.">
              <Field label="Name" htmlFor="new-category-name">
                <Input id="new-category-name" name="name" required placeholder="Laptops" />
              </Field>
              <Field label="Description (optional)" htmlFor="new-category-description">
                <Textarea id="new-category-description" name="description" rows={2} placeholder="Short line shown on the homepage category card" />
              </Field>
              <Field label="Image URL (optional)" htmlFor="new-category-image">
                <Input id="new-category-image" name="imageUrl" placeholder="/products/... or https://..." />
              </Field>
              <Field label="Sort order" htmlFor="new-category-sort">
                <Input id="new-category-sort" name="sortOrder" type="number" min={0} defaultValue={0} />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox name="isActive" defaultChecked /> Visible in store
              </label>
            </ActionForm>
          </CardContent>
        </Card>

        <div>
          {categories.length === 0 ? (
            <EmptyState icon={<FolderTree className="size-8" aria-hidden />} title="No categories yet" description="Create your first category on the left." />
          ) : (
            <ul className="space-y-3">
              {categories.map((category) => (
                <li key={category.id}>
                  <Card>
                    <CardContent className="p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          {category.imageUrl ? (
                            <img src={category.imageUrl} alt="" width={44} height={44} className="size-11 rounded-control border border-line bg-brand-50 object-cover" />
                          ) : (
                            <span className="flex size-11 items-center justify-center rounded-control border border-dashed border-line bg-surface text-muted">
                              <FolderTree className="size-4" aria-hidden />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-navy-900">
                              {category.name} <span className="ml-1 text-xs font-normal text-muted">/category/{category.slug}</span>
                            </p>
                            <p className="text-xs text-muted">
                              {category._count.products} product{category._count.products === 1 ? "" : "s"} · order {category.sortOrder}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={category.isActive ? "success" : "neutral"}>{category.isActive ? "Visible" : "Hidden"}</Badge>
                          <ActionButton
                            action={archiveCategoryAction.bind(null, category.id)}
                            variant="ghost"
                            size="sm"
                            confirmMessage={`Archive "${category.name}"? Categories with products cannot be archived.`}
                          >
                            Archive
                          </ActionButton>
                        </div>
                      </div>
                      <details className="mt-3">
                        <summary className="cursor-pointer text-sm font-semibold text-brand-600">Edit category</summary>
                        <div className="mt-3">
                          <ActionForm action={saveCategoryAction} submitLabel="Save changes" buttonSize="sm" successText="Category saved.">
                            <input type="hidden" name="id" value={category.id} />
                            <div className="grid gap-3 sm:grid-cols-2">
                              <Field label="Name" htmlFor={`name-${category.id}`}>
                                <Input id={`name-${category.id}`} name="name" defaultValue={category.name} required />
                              </Field>
                              <Field label="Sort order" htmlFor={`sort-${category.id}`}>
                                <Input id={`sort-${category.id}`} name="sortOrder" type="number" min={0} defaultValue={category.sortOrder} />
                              </Field>
                              <Field label="Description" htmlFor={`desc-${category.id}`} className="sm:col-span-2">
                                <Input id={`desc-${category.id}`} name="description" defaultValue={category.description ?? ""} />
                              </Field>
                              <Field label="Image URL" htmlFor={`img-${category.id}`} className="sm:col-span-2">
                                <Input id={`img-${category.id}`} name="imageUrl" defaultValue={category.imageUrl ?? ""} />
                              </Field>
                            </div>
                            <label className="flex items-center gap-2 text-sm">
                              <Checkbox name="isActive" defaultChecked={category.isActive} /> Visible in store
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
