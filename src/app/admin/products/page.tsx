import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, Package, Plus } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { buildQuery, formatIDR, parsePage } from "@/lib/utils";
import { archiveProductAction, restoreProductAction } from "@/app/actions/admin/catalog";
import { ActionButton } from "@/components/ui/action-button";
import { ProductStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Products" };

const PER_PAGE = 15;

export default async function AdminProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireStaffPage(PERMISSIONS.PRODUCTS_VIEW);
  const canManage = hasPermission(user.permissions, PERMISSIONS.PRODUCTS_MANAGE);
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim() ?? "";
  const statusRaw = Array.isArray(sp.status) ? sp.status[0] : sp.status;
  const status = statusRaw === "ACTIVE" || statusRaw === "DRAFT" || statusRaw === "ARCHIVED" ? statusRaw : "";
  const page = parsePage(sp.page);

  const where = {
    ...(status === "ARCHIVED" ? { deletedAt: { not: null } } : { deletedAt: null, ...(status ? { status: status as "ACTIVE" | "DRAFT" } : {}) }),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { sku: { contains: q, mode: "insensitive" as const } }] } : {}),
  };

  const [total, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      include: {
        category: { select: { name: true } },
        brand: { select: { name: true } },
        inventory: { select: { quantity: true, reserved: true, minStock: true } },
        images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], take: 1 },
      },
    }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div>
      <PageHeader
        title="Products"
        description={`${total} product${total === 1 ? "" : "s"} match the current view.`}
        actions={
          canManage ? (
            <Button asChild>
              <Link href="/admin/products/new">
                <Plus aria-hidden /> Add product
              </Link>
            </Button>
          ) : undefined
        }
      />

      <Card className="mb-5 p-4">
        <form method="get" action="/admin/products" className="flex flex-wrap items-end gap-3">
          <div className="min-w-52 flex-1">
            <label htmlFor="q" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
              Search
            </label>
            <Input id="q" name="q" defaultValue={q} placeholder="Name or SKU" className="h-9" />
          </div>
          <div>
            <label htmlFor="status" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
              Status
            </label>
            <Select id="status" name="status" defaultValue={status} className="h-9 w-40">
              <option value="">All live products</option>
              <option value="ACTIVE">Active</option>
              <option value="DRAFT">Draft</option>
              <option value="ARCHIVED">Archived</option>
            </Select>
          </div>
          <Button type="submit" variant="secondary" size="sm" className="h-9">
            Apply
          </Button>
          {(q || status) && (
            <Button asChild variant="ghost" size="sm" className="h-9">
              <Link href="/admin/products">Clear</Link>
            </Button>
          )}
        </form>
      </Card>

      {products.length === 0 ? (
        <EmptyState
          icon={<Package className="size-8" aria-hidden />}
          title="No products found"
          description={q || status ? "Try a different search or status filter." : "Add your first product to start selling."}
          action={
            canManage ? (
              <Button asChild>
                <Link href="/admin/products/new">Add product</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>Category &amp; brand</Th>
                <Th>Price</Th>
                <Th>Stock</Th>
                <Th>Status</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => {
                const inv = product.inventory;
                const available = inv ? inv.quantity - inv.reserved : 0;
                const low = inv ? available <= inv.minStock : true;
                return (
                  <tr key={product.id} className="align-top hover:bg-surface/60">
                    <Td>
                      <div className="flex items-center gap-3">
                        {product.images[0] ? (
                          <img src={product.images[0].url} alt="" width={44} height={44} className="size-11 shrink-0 rounded-control border border-line bg-brand-50 object-cover" />
                        ) : (
                          <span className="flex size-11 shrink-0 items-center justify-center rounded-control border border-dashed border-line bg-surface text-muted">
                            <Package className="size-4" aria-hidden />
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="font-medium text-navy-900">{product.name}</p>
                          <p className="font-mono text-xs text-muted">
                            {product.sku}
                            {product.isFeatured ? " · Featured" : ""}
                          </p>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <p className="text-sm">{product.category.name}</p>
                      <p className="text-xs text-muted">{product.brand.name}</p>
                    </Td>
                    <Td className="whitespace-nowrap">
                      {product.discountPrice ? (
                        <>
                          <p className="font-semibold text-navy-900">{formatIDR(product.discountPrice)}</p>
                          <p className="text-xs text-muted line-through">{formatIDR(product.price)}</p>
                        </>
                      ) : (
                        <p className="font-semibold text-navy-900">{formatIDR(product.price)}</p>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap">
                      <p className={low ? "font-semibold text-danger" : "font-semibold text-navy-900"}>{available} available</p>
                      <p className="text-xs text-muted">
                        {inv ? `${inv.quantity} on hand · ${inv.reserved} reserved` : "No stock record"}
                      </p>
                    </Td>
                    <Td>
                      <ProductStatusBadge status={product.status} />
                    </Td>
                    <Td>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {product.deletedAt ? (
                          canManage ? (
                            <ActionButton action={restoreProductAction.bind(null, product.id)} variant="outline" size="sm">
                              Restore
                            </ActionButton>
                          ) : null
                        ) : (
                          <>
                            {product.status === "ACTIVE" && (
                              <Button asChild variant="ghost" size="sm">
                                <Link href={`/products/${product.slug}`} target="_blank">
                                  <ExternalLink aria-hidden /> View
                                </Link>
                              </Button>
                            )}
                            {canManage && (
                              <>
                                <Button asChild variant="outline" size="sm">
                                  <Link href={`/admin/products/${product.id}`}>Edit</Link>
                                </Button>
                                <ActionButton
                                  action={archiveProductAction.bind(null, product.id)}
                                  variant="ghost"
                                  size="sm"
                                  confirmMessage={`Archive "${product.name}"? It will be removed from the storefront and customer carts.`}
                                >
                                  Archive
                                </ActionButton>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}

      <Pagination
        page={Math.min(page, totalPages)}
        totalPages={totalPages}
        buildHref={(p) => `/admin/products${buildQuery({ q: q || undefined, status: status || undefined, page: p > 1 ? String(p) : undefined })}`}
        className="mt-6"
      />
    </div>
  );
}
