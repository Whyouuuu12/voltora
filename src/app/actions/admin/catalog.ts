"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { DomainError, fieldErrorsFromZod, formString, toFailure } from "@/lib/action-utils";
import { writeAudit } from "@/lib/audit";
import { isAllowedImageUrl, saveImage, UploadError } from "@/lib/storage";
import { slugify } from "@/lib/utils";
import { PRODUCT_STATUSES, type ActionResult } from "@/lib/types";

const MAX_IMAGES = 8;
const MAX_SPECS = 30;

function revalidateCatalog(slug?: string) {
  revalidatePath("/");
  revalidatePath("/products");
  revalidatePath("/admin/products");
  revalidatePath("/admin/categories");
  revalidatePath("/admin/brands");
  if (slug) revalidatePath(`/products/${slug}`);
}

async function uniqueSlug(model: "product" | "category" | "brand", base: string, excludeId?: string): Promise<string> {
  const root = slugify(base).slice(0, 80) || "item";
  for (let i = 1; i <= 50; i++) {
    const candidate = i === 1 ? root : `${root}-${i}`;
    const where = { slug: candidate, ...(excludeId ? { NOT: { id: excludeId } } : {}) };
    const found =
      model === "product"
        ? await prisma.product.findFirst({ where, select: { id: true } })
        : model === "category"
          ? await prisma.category.findFirst({ where, select: { id: true } })
          : await prisma.brand.findFirst({ where, select: { id: true } });
    if (!found) return candidate;
  }
  throw new DomainError("Could not generate a unique slug. Use a different name.");
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

const productSchema = z.object({
  name: z.string().trim().min(3, "Name must be at least 3 characters").max(140),
  sku: z.string().trim().min(2, "SKU is required").max(40).transform((v) => v.toUpperCase()),
  barcode: z.string().trim().max(40).optional(),
  shortDescription: z.string().trim().max(300).optional(),
  description: z.string().trim().min(20, "Description must be at least 20 characters").max(8000),
  categoryId: z.string().uuid("Choose a category"),
  brandId: z.string().uuid("Choose a brand"),
  purchasePrice: z.coerce.number().int("Use whole rupiah").min(0, "Cannot be negative").max(2_000_000_000),
  price: z.coerce.number().int("Use whole rupiah").min(1000, "Price must be at least Rp 1.000").max(2_000_000_000),
  discountPrice: z.coerce.number().int("Use whole rupiah").min(0).max(2_000_000_000).optional(),
  warrantyMonths: z.coerce.number().int().min(0).max(120),
  warrantyInfo: z.string().trim().max(500).optional(),
  weightGram: z.coerce.number().int().min(0).max(500_000),
  status: z.enum(PRODUCT_STATUSES),
  isFeatured: z.boolean(),
  minStock: z.coerce.number().int().min(0).max(100_000),
  initialStock: z.coerce.number().int().min(0).max(100_000),
});

interface SpecInput {
  name: string;
  value: string;
}

function parseSpecs(raw: string): SpecInput[] {
  if (!raw.trim()) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new DomainError("Specifications could not be read. Remove the broken rows and try again.");
  }
  if (!Array.isArray(data)) throw new DomainError("Specifications format is invalid.");
  const specs: SpecInput[] = [];
  const seen = new Set<string>();
  for (const row of data) {
    if (!row || typeof row !== "object") continue;
    const name = String((row as Record<string, unknown>).name ?? "").trim().slice(0, 80);
    const value = String((row as Record<string, unknown>).value ?? "").trim().slice(0, 300);
    if (!name && !value) continue;
    if (!name || !value) throw new DomainError("Every specification row needs both a name and a value.");
    const key = name.toLowerCase();
    if (seen.has(key)) throw new DomainError(`Specification "${name}" appears more than once.`);
    seen.add(key);
    specs.push({ name, value });
    if (specs.length > MAX_SPECS) throw new DomainError(`Keep specifications to ${MAX_SPECS} rows or fewer.`);
  }
  return specs;
}

function parseImageUrls(raw: string): string[] {
  if (!raw.trim()) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new DomainError("Image list could not be read. Reload the page and try again.");
  }
  if (!Array.isArray(data)) throw new DomainError("Image list format is invalid.");
  const urls = data.filter((v): v is string => typeof v === "string").map((v) => v.trim()).filter(Boolean);
  for (const url of urls) {
    if (!isAllowedImageUrl(url)) throw new DomainError("One of the image URLs is not allowed. Use an uploaded image or an https URL from an approved host.");
  }
  return urls;
}

export async function saveProductAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.PRODUCTS_MANAGE);
    const idRaw = formString(formData, "id");
    const id = idRaw || undefined;
    const parsed = productSchema.safeParse({
      name: formString(formData, "name"),
      sku: formString(formData, "sku"),
      barcode: formString(formData, "barcode") || undefined,
      shortDescription: formString(formData, "shortDescription") || undefined,
      description: formString(formData, "description"),
      categoryId: formString(formData, "categoryId"),
      brandId: formString(formData, "brandId"),
      purchasePrice: formString(formData, "purchasePrice"),
      price: formString(formData, "price"),
      discountPrice: formString(formData, "discountPrice") || undefined,
      warrantyMonths: formString(formData, "warrantyMonths") || "0",
      warrantyInfo: formString(formData, "warrantyInfo") || undefined,
      weightGram: formString(formData, "weightGram") || "0",
      status: formString(formData, "status"),
      isFeatured: formString(formData, "isFeatured") === "on" || formString(formData, "isFeatured") === "true",
      minStock: formString(formData, "minStock") || "0",
      initialStock: formString(formData, "initialStock") || "0",
    });
    if (!parsed.success) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    }
    const input = parsed.data;
    if (input.discountPrice != null && input.discountPrice > 0 && input.discountPrice >= input.price) {
      return { ok: false, error: "Check the discount price.", fieldErrors: { discountPrice: "Discount price must be lower than the regular price." } };
    }
    const discountPrice = input.discountPrice && input.discountPrice > 0 ? input.discountPrice : null;

    const [category, brand] = await Promise.all([
      prisma.category.findFirst({ where: { id: input.categoryId, deletedAt: null }, select: { id: true } }),
      prisma.brand.findFirst({ where: { id: input.brandId, deletedAt: null }, select: { id: true } }),
    ]);
    if (!category) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { categoryId: "Choose an active category." } };
    if (!brand) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { brandId: "Choose an active brand." } };

    const specs = parseSpecs(formString(formData, "specsJson"));
    const existingUrls = parseImageUrls(formString(formData, "imagesJson"));
    const files = formData.getAll("imageFiles").filter((v): v is File => v instanceof File && v.size > 0);
    if (existingUrls.length + files.length > MAX_IMAGES) {
      return { ok: false, error: `A product can have up to ${MAX_IMAGES} images. Remove some before saving.` };
    }
    const uploaded: string[] = [];
    for (const file of files) {
      try {
        const saved = await saveImage(file);
        uploaded.push(saved.url);
      } catch (error) {
        if (error instanceof UploadError) {
          return { ok: false, error: `Image upload failed: ${error.message}`, fieldErrors: { imageFiles: error.message } };
        }
        throw error;
      }
    }
    const images = [...existingUrls, ...uploaded];

    const skuClash = await prisma.product.findFirst({ where: { sku: input.sku, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
    if (skuClash) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { sku: "Another product already uses this SKU." } };

    if (id) {
      const existing = await prisma.product.findFirst({ where: { id, deletedAt: null }, select: { id: true, slug: true } });
      if (!existing) throw new DomainError("Product not found");
      const newSlug = existing.slug;
      await prisma.$transaction(async (tx) => {
        await tx.product.update({
          where: { id },
          data: {
            name: input.name,
            sku: input.sku,
            barcode: input.barcode ?? null,
            shortDescription: input.shortDescription ?? null,
            description: input.description,
            categoryId: input.categoryId,
            brandId: input.brandId,
            purchasePrice: input.purchasePrice,
            price: input.price,
            discountPrice,
            warrantyMonths: input.warrantyMonths,
            warrantyInfo: input.warrantyInfo ?? null,
            weightGram: input.weightGram,
            status: input.status,
            isFeatured: input.isFeatured,
          },
        });
        await tx.productImage.deleteMany({ where: { productId: id } });
        if (images.length > 0) {
          await tx.productImage.createMany({ data: images.map((url, index) => ({ productId: id, url, alt: input.name, sortOrder: index })) });
        }
        await tx.productSpecification.deleteMany({ where: { productId: id } });
        if (specs.length > 0) {
          await tx.productSpecification.createMany({ data: specs.map((spec, index) => ({ productId: id, name: spec.name, value: spec.value, sortOrder: index })) });
        }
        await tx.inventory.upsert({ where: { productId: id }, create: { productId: id, minStock: input.minStock }, update: { minStock: input.minStock } });
      });
      await writeAudit({ actor: staff, action: "PRODUCT_UPDATED", entityType: "Product", entityId: id, summary: `Updated product ${input.name} (${input.sku})` });
      revalidateCatalog(newSlug);
      return { ok: true, message: "Product saved." };
    }

    const slug = await uniqueSlug("product", input.name);
    const created = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          name: input.name,
          slug,
          sku: input.sku,
          barcode: input.barcode ?? null,
          shortDescription: input.shortDescription ?? null,
          description: input.description,
          categoryId: input.categoryId,
          brandId: input.brandId,
          purchasePrice: input.purchasePrice,
          price: input.price,
          discountPrice,
          warrantyMonths: input.warrantyMonths,
          warrantyInfo: input.warrantyInfo ?? null,
          weightGram: input.weightGram,
          status: input.status,
          isFeatured: input.isFeatured,
          images: { create: images.map((url, index) => ({ url, alt: input.name, sortOrder: index })) },
          specifications: { create: specs.map((spec, index) => ({ name: spec.name, value: spec.value, sortOrder: index })) },
          inventory: { create: { quantity: input.initialStock, minStock: input.minStock } },
        },
      });
      if (input.initialStock > 0) {
        await tx.inventoryMovement.create({
          data: {
            productId: product.id,
            type: "IN",
            quantity: input.initialStock,
            quantityAfter: input.initialStock,
            note: "Initial stock on product creation",
            createdById: staff.id,
          },
        });
      }
      return product;
    });
    await writeAudit({ actor: staff, action: "PRODUCT_CREATED", entityType: "Product", entityId: created.id, summary: `Created product ${input.name} (${input.sku})` });
    revalidateCatalog(slug);
    return { ok: true, message: "Product created." };
  } catch (error) {
    return toFailure(error);
  }
}

export async function archiveProductAction(productId: string): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.PRODUCTS_MANAGE);
    const id = z.string().uuid().parse(productId);
    const product = await prisma.product.findFirst({ where: { id, deletedAt: null }, select: { id: true, name: true, slug: true } });
    if (!product) throw new DomainError("Product not found");
    await prisma.$transaction([
      prisma.product.update({ where: { id }, data: { deletedAt: new Date(), status: "ARCHIVED", isFeatured: false } }),
      prisma.cartItem.deleteMany({ where: { productId: id } }),
      prisma.wishlistItem.deleteMany({ where: { productId: id } }),
    ]);
    await writeAudit({ actor: staff, action: "PRODUCT_ARCHIVED", entityType: "Product", entityId: id, summary: `Archived product ${product.name}` });
    revalidateCatalog(product.slug);
    return { ok: true, message: "Product archived." };
  } catch (error) {
    return toFailure(error);
  }
}

export async function restoreProductAction(productId: string): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.PRODUCTS_MANAGE);
    const id = z.string().uuid().parse(productId);
    const product = await prisma.product.findFirst({ where: { id, deletedAt: { not: null } }, select: { id: true, name: true, slug: true } });
    if (!product) throw new DomainError("Archived product not found");
    await prisma.product.update({ where: { id }, data: { deletedAt: null, status: "DRAFT" } });
    await writeAudit({ actor: staff, action: "PRODUCT_RESTORED", entityType: "Product", entityId: id, summary: `Restored product ${product.name} as draft` });
    revalidateCatalog(product.slug);
    return { ok: true, message: "Product restored as draft." };
  } catch (error) {
    return toFailure(error);
  }
}

// ---------------------------------------------------------------------------
// Categories & brands
// ---------------------------------------------------------------------------

const categorySchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(80),
  description: z.string().trim().max(300).optional(),
  imageUrl: z.string().trim().max(500).optional(),
  sortOrder: z.coerce.number().int().min(0).max(999),
  isActive: z.boolean(),
});

export async function saveCategoryAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.CATEGORIES_MANAGE);
    const id = formString(formData, "id") || undefined;
    const parsed = categorySchema.safeParse({
      name: formString(formData, "name"),
      description: formString(formData, "description") || undefined,
      imageUrl: formString(formData, "imageUrl") || undefined,
      sortOrder: formString(formData, "sortOrder") || "0",
      isActive: formString(formData, "isActive") === "on",
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;
    if (input.imageUrl && !isAllowedImageUrl(input.imageUrl)) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { imageUrl: "Use an uploaded image or an https URL from an approved host." } };
    }
    if (id) {
      const existing = await prisma.category.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
      if (!existing) throw new DomainError("Category not found");
      await prisma.category.update({
        where: { id },
        data: { name: input.name, description: input.description ?? null, imageUrl: input.imageUrl ?? null, sortOrder: input.sortOrder, isActive: input.isActive },
      });
      await writeAudit({ actor: staff, action: "CATEGORY_UPDATED", entityType: "Category", entityId: id, summary: `Updated category ${input.name}` });
      revalidateCatalog();
      return { ok: true, message: "Category saved." };
    }
    const slug = await uniqueSlug("category", input.name);
    const created = await prisma.category.create({
      data: { name: input.name, slug, description: input.description ?? null, imageUrl: input.imageUrl ?? null, sortOrder: input.sortOrder, isActive: input.isActive },
    });
    await writeAudit({ actor: staff, action: "CATEGORY_CREATED", entityType: "Category", entityId: created.id, summary: `Created category ${input.name}` });
    revalidateCatalog();
    return { ok: true, message: "Category created." };
  } catch (error) {
    return toFailure(error);
  }
}

export async function archiveCategoryAction(categoryId: string): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.CATEGORIES_MANAGE);
    const id = z.string().uuid().parse(categoryId);
    const category = await prisma.category.findFirst({ where: { id, deletedAt: null }, select: { id: true, name: true, _count: { select: { products: { where: { deletedAt: null } } } } } });
    if (!category) throw new DomainError("Category not found");
    if (category._count.products > 0) throw new DomainError(`Move or archive the ${category._count.products} product(s) in this category first.`);
    await prisma.category.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
    await writeAudit({ actor: staff, action: "CATEGORY_ARCHIVED", entityType: "Category", entityId: id, summary: `Archived category ${category.name}` });
    revalidateCatalog();
    return { ok: true, message: "Category archived." };
  } catch (error) {
    return toFailure(error);
  }
}

const brandSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(80),
  description: z.string().trim().max(300).optional(),
  logoUrl: z.string().trim().max(500).optional(),
  isActive: z.boolean(),
});

export async function saveBrandAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.BRANDS_MANAGE);
    const id = formString(formData, "id") || undefined;
    const parsed = brandSchema.safeParse({
      name: formString(formData, "name"),
      description: formString(formData, "description") || undefined,
      logoUrl: formString(formData, "logoUrl") || undefined,
      isActive: formString(formData, "isActive") === "on",
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;
    if (input.logoUrl && !isAllowedImageUrl(input.logoUrl)) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { logoUrl: "Use an uploaded image or an https URL from an approved host." } };
    }
    if (id) {
      const existing = await prisma.brand.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
      if (!existing) throw new DomainError("Brand not found");
      await prisma.brand.update({
        where: { id },
        data: { name: input.name, description: input.description ?? null, logoUrl: input.logoUrl ?? null, isActive: input.isActive },
      });
      await writeAudit({ actor: staff, action: "BRAND_UPDATED", entityType: "Brand", entityId: id, summary: `Updated brand ${input.name}` });
      revalidateCatalog();
      return { ok: true, message: "Brand saved." };
    }
    const slug = await uniqueSlug("brand", input.name);
    const created = await prisma.brand.create({
      data: { name: input.name, slug, description: input.description ?? null, logoUrl: input.logoUrl ?? null, isActive: input.isActive },
    });
    await writeAudit({ actor: staff, action: "BRAND_CREATED", entityType: "Brand", entityId: created.id, summary: `Created brand ${input.name}` });
    revalidateCatalog();
    return { ok: true, message: "Brand created." };
  } catch (error) {
    return toFailure(error);
  }
}

export async function archiveBrandAction(brandId: string): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.BRANDS_MANAGE);
    const id = z.string().uuid().parse(brandId);
    const brand = await prisma.brand.findFirst({ where: { id, deletedAt: null }, select: { id: true, name: true, _count: { select: { products: { where: { deletedAt: null } } } } } });
    if (!brand) throw new DomainError("Brand not found");
    if (brand._count.products > 0) throw new DomainError(`Move or archive the ${brand._count.products} product(s) from this brand first.`);
    await prisma.brand.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
    await writeAudit({ actor: staff, action: "BRAND_ARCHIVED", entityType: "Brand", entityId: id, summary: `Archived brand ${brand.name}` });
    revalidateCatalog();
    return { ok: true, message: "Brand archived." };
  } catch (error) {
    return toFailure(error);
  }
}
