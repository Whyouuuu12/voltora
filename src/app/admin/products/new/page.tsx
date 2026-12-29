import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/card";
import { ProductForm } from "@/components/admin/product-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "New product" };

export default async function AdminNewProductPage() {
  await requireStaffPage(PERMISSIONS.PRODUCTS_MANAGE);
  const [categories, brands] = await Promise.all([
    prisma.category.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.brand.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <div>
      <Link href="/admin/products" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Back to products
      </Link>
      <PageHeader title="Add product" description="Create a product with pricing, stock, images and specifications." />
      {categories.length === 0 || brands.length === 0 ? (
        <p className="rounded-card border border-warning/20 bg-warning-bg px-4 py-3 text-sm text-warning">
          Add at least one category and one brand before creating products.
        </p>
      ) : (
        <ProductForm categories={categories} brands={brands} />
      )}
    </div>
  );
}
