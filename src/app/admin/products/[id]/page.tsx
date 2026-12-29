import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { restoreProductAction } from "@/app/actions/admin/catalog";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { Alert, PageHeader } from "@/components/ui/card";
import { ProductForm } from "@/components/admin/product-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit product" };

export default async function AdminEditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireStaffPage(PERMISSIONS.PRODUCTS_MANAGE);

  const [product, categories, brands] = await Promise.all([
    prisma.product.findUnique({
      where: { id },
      include: {
        images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
        specifications: { orderBy: { sortOrder: "asc" } },
        inventory: true,
      },
    }),
    prisma.category.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.brand.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  if (!product) notFound();

  const selectableCategories = categories.some((c) => c.id === product.categoryId)
    ? categories
    : [{ id: product.categoryId, name: "(archived category)" }, ...categories];
  const selectableBrands = brands.some((b) => b.id === product.brandId) ? brands : [{ id: product.brandId, name: "(archived brand)" }, ...brands];

  const onHand = product.inventory?.quantity ?? 0;
  const reserved = product.inventory?.reserved ?? 0;

  return (
    <div>
      <Link href="/admin/products" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Back to products
      </Link>
      <PageHeader
        title={product.name}
        description={`SKU ${product.sku} · /products/${product.slug}`}
        actions={
          <>
            {product.status === "ACTIVE" && !product.deletedAt && (
              <Button asChild variant="outline">
                <Link href={`/products/${product.slug}`} target="_blank">
                  <ExternalLink aria-hidden /> View in store
                </Link>
              </Button>
            )}
            <Button asChild variant="outline">
              <Link href={`/admin/inventory/${product.id}`}>Stock history</Link>
            </Button>
          </>
        }
      />
      {product.deletedAt ? (
        <div className="max-w-xl space-y-4">
          <Alert tone="warning">This product is archived and hidden from the storefront. Restore it as a draft to edit and publish it again.</Alert>
          <ActionButton action={restoreProductAction.bind(null, product.id)} variant="primary">
            Restore product as draft
          </ActionButton>
        </div>
      ) : (
        <ProductForm
          categories={selectableCategories}
          brands={selectableBrands}
          product={{
            id: product.id,
            slug: product.slug,
            name: product.name,
            sku: product.sku,
            barcode: product.barcode,
            shortDescription: product.shortDescription,
            description: product.description,
            categoryId: product.categoryId,
            brandId: product.brandId,
            purchasePrice: product.purchasePrice,
            price: product.price,
            discountPrice: product.discountPrice,
            warrantyMonths: product.warrantyMonths,
            warrantyInfo: product.warrantyInfo,
            weightGram: product.weightGram,
            status: product.status,
            isFeatured: product.isFeatured,
            minStock: product.inventory?.minStock ?? 5,
            onHand,
            reserved,
            available: Math.max(0, onHand - reserved),
            images: product.images.map((img) => img.url),
            specs: product.specifications.map((spec) => ({ name: spec.name, value: spec.value })),
          }}
        />
      )}
    </div>
  );
}
