import { Prisma } from "@prisma/client";
import { prisma } from "./db";

export interface ProductCardData {
  id: string;
  name: string;
  slug: string;
  price: number;
  discountPrice: number | null;
  shortDescription: string | null;
  brandName: string;
  brandSlug: string;
  categoryName: string;
  categorySlug: string;
  available: number;
  imageUrl: string | null;
  avgRating: number;
  reviewCount: number;
  soldCount: number;
  isFeatured: boolean;
  createdAt: string;
}

export type CatalogSort = "newest" | "price_asc" | "price_desc" | "popular" | "rating" | "relevance";

export interface CatalogFilters {
  q?: string;
  category?: string;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  availability?: "in_stock" | "out_of_stock";
  deals?: boolean;
  featured?: boolean;
  sort?: CatalogSort;
  page?: number;
  perPage?: number;
}

export interface CatalogResult {
  items: ProductCardData[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
}

export const CATALOG_SORTS: { value: CatalogSort; label: string }[] = [
  { value: "relevance", label: "Featured first" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "popular", label: "Most popular" },
  { value: "rating", label: "Highest rated" },
];

const ORDER_BY: Record<CatalogSort, Prisma.Sql> = {
  relevance: Prisma.sql`p."isFeatured" DESC, sold.total_sold DESC, p."createdAt" DESC`,
  newest: Prisma.sql`p."createdAt" DESC`,
  price_asc: Prisma.sql`COALESCE(p."discountPrice", p.price) ASC, p."createdAt" DESC`,
  price_desc: Prisma.sql`COALESCE(p."discountPrice", p.price) DESC, p."createdAt" DESC`,
  popular: Prisma.sql`sold.total_sold DESC, COALESCE(rv.avg_rating, 0) DESC, p."createdAt" DESC`,
  rating: Prisma.sql`COALESCE(rv.avg_rating, 0) DESC, COALESCE(rv.review_count, 0) DESC, sold.total_sold DESC`,
};

const SOLD_LATERAL = Prisma.sql`
  LEFT JOIN LATERAL (
    SELECT COALESCE(SUM(oi.quantity), 0)::int AS total_sold
    FROM order_items oi
    JOIN orders o ON o.id = oi."orderId"
    WHERE oi."productId" = p.id
      AND o.status IN ('PAID', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED', 'COMPLETED')
  ) sold ON TRUE`;

const RATING_LATERAL = Prisma.sql`
  LEFT JOIN LATERAL (
    SELECT AVG(r.rating)::float8 AS avg_rating, COUNT(*)::int AS review_count
    FROM reviews r
    WHERE r."productId" = p.id AND r.status = 'APPROVED'
  ) rv ON TRUE`;

const IMAGE_LATERAL = Prisma.sql`
  LEFT JOIN LATERAL (
    SELECT pi.url FROM product_images pi
    WHERE pi."productId" = p.id
    ORDER BY pi."sortOrder" ASC, pi."createdAt" ASC
    LIMIT 1
  ) img ON TRUE`;

const BASE_JOINS = Prisma.sql`
  FROM products p
  JOIN categories c ON c.id = p."categoryId"
  JOIN brands b ON b.id = p."brandId"
  LEFT JOIN inventory inv ON inv."productId" = p.id`;

function likePattern(raw: string): string {
  return `%${raw.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

function buildWhere(filters: CatalogFilters): Prisma.Sql {
  const parts: Prisma.Sql[] = [
    Prisma.sql`p."deletedAt" IS NULL AND p.status = 'ACTIVE'`,
    Prisma.sql`c."deletedAt" IS NULL AND c."isActive" = true`,
    Prisma.sql`b."deletedAt" IS NULL AND b."isActive" = true`,
  ];
  const q = filters.q?.trim();
  if (q) {
    const pattern = likePattern(q);
    parts.push(Prisma.sql`(p.name ILIKE ${pattern} ESCAPE '\\' OR p.sku ILIKE ${pattern} ESCAPE '\\' OR b.name ILIKE ${pattern} ESCAPE '\\')`);
  }
  if (filters.category) parts.push(Prisma.sql`c.slug = ${filters.category}`);
  if (filters.brand) parts.push(Prisma.sql`b.slug = ${filters.brand}`);
  if (filters.minPrice != null) parts.push(Prisma.sql`COALESCE(p."discountPrice", p.price) >= ${filters.minPrice}`);
  if (filters.maxPrice != null) parts.push(Prisma.sql`COALESCE(p."discountPrice", p.price) <= ${filters.maxPrice}`);
  if (filters.minRating != null && filters.minRating > 0) {
    parts.push(Prisma.sql`COALESCE(rv.avg_rating, 0) >= ${filters.minRating}`);
  }
  if (filters.availability === "in_stock") parts.push(Prisma.sql`COALESCE(inv.quantity - inv.reserved, 0) > 0`);
  if (filters.availability === "out_of_stock") parts.push(Prisma.sql`COALESCE(inv.quantity - inv.reserved, 0) <= 0`);
  if (filters.deals) parts.push(Prisma.sql`p."discountPrice" IS NOT NULL`);
  if (filters.featured) parts.push(Prisma.sql`p."isFeatured" = true`);
  return Prisma.join(parts, " AND ");
}

interface RawCatalogRow {
  id: string;
  name: string;
  slug: string;
  price: number;
  discountPrice: number | null;
  shortDescription: string | null;
  brandName: string;
  brandSlug: string;
  categoryName: string;
  categorySlug: string;
  available: number;
  imageUrl: string | null;
  avgRating: number;
  reviewCount: number;
  soldCount: number;
  isFeatured: boolean;
  createdAt: Date;
}

const FILTER_LATERALS = Prisma.sql`${RATING_LATERAL} ${SOLD_LATERAL}`;

/** Catalog query used by the storefront, search and home sections. All user input is parameterized. */
export async function queryCatalog(filters: CatalogFilters = {}): Promise<CatalogResult> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const perPage = Math.max(1, Math.min(48, Math.floor(filters.perPage ?? 12)));
  const sort: CatalogSort = filters.sort && filters.sort in ORDER_BY ? filters.sort : "relevance";
  const where = buildWhere(filters);

  const countRows = await prisma.$queryRaw<{ count: number }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS count
    ${BASE_JOINS}
    ${RATING_LATERAL}
    WHERE ${where}
  `);
  const total = countRows[0]?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * perPage;

  const rows = await prisma.$queryRaw<RawCatalogRow[]>(Prisma.sql`
    SELECT
      p.id, p.name, p.slug, p.price, p."discountPrice", p."shortDescription",
      p."isFeatured", p."createdAt",
      b.name AS "brandName", b.slug AS "brandSlug",
      c.name AS "categoryName", c.slug AS "categorySlug",
      COALESCE(inv.quantity - inv.reserved, 0)::int AS available,
      img.url AS "imageUrl",
      COALESCE(rv.avg_rating, 0)::float8 AS "avgRating",
      COALESCE(rv.review_count, 0)::int AS "reviewCount",
      COALESCE(sold.total_sold, 0)::int AS "soldCount"
    ${BASE_JOINS}
    ${FILTER_LATERALS}
    ${IMAGE_LATERAL}
    WHERE ${where}
    ORDER BY ${ORDER_BY[sort]}
    LIMIT ${perPage} OFFSET ${offset}
  `);

  const items: ProductCardData[] = rows.map((row) => ({
    ...row,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  }));

  return { items, total, page: safePage, perPage, totalPages };
}

export interface CategoryWithCount {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  productCount: number;
}

export async function getActiveCategoriesWithCounts(): Promise<CategoryWithCount[]> {
  const categories = await prisma.category.findMany({
    where: { isActive: true, deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      imageUrl: true,
      _count: { select: { products: { where: { status: "ACTIVE", deletedAt: null } } } },
    },
  });
  return categories.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description,
    imageUrl: c.imageUrl,
    productCount: c._count.products,
  }));
}

export async function getActiveBrandsWithCounts() {
  const brands = await prisma.brand.findMany({
    where: { isActive: true, deletedAt: null },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      logoUrl: true,
      _count: { select: { products: { where: { status: "ACTIVE", deletedAt: null } } } },
    },
  });
  return brands.map((b) => ({ id: b.id, name: b.name, slug: b.slug, logoUrl: b.logoUrl, productCount: b._count.products }));
}

/** Search suggestions for the header autocomplete. */
export async function searchSuggestions(term: string, limit = 6) {
  const pattern = likePattern(term);
  const rows = await prisma.$queryRaw<
    { id: string; name: string; slug: string; price: number; discountPrice: number | null; imageUrl: string | null; brandName: string }[]
  >(Prisma.sql`
    SELECT p.id, p.name, p.slug, p.price, p."discountPrice", b.name AS "brandName", img.url AS "imageUrl"
    FROM products p
    JOIN brands b ON b.id = p."brandId"
    JOIN categories c ON c.id = p."categoryId"
    ${IMAGE_LATERAL}
    WHERE p."deletedAt" IS NULL AND p.status = 'ACTIVE' AND c."isActive" = true AND c."deletedAt" IS NULL
      AND b."isActive" = true AND b."deletedAt" IS NULL
      AND (p.name ILIKE ${pattern} ESCAPE '\\' OR p.sku ILIKE ${pattern} ESCAPE '\\')
    ORDER BY p."isFeatured" DESC, p."createdAt" DESC
    LIMIT ${limit}
  `);
  return rows;
}
