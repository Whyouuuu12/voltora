import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db";

/**
 * Distinct brands, categories and price bounds for the active catalog. Cached
 * briefly so filter sidebars do not rescan the table on every request.
 */
export const getFilterFacets = unstable_cache(
  async () => {
    const [brands, categories, bounds] = await Promise.all([
      prisma.brand.findMany({
        where: { isActive: true, deletedAt: null, products: { some: { status: "ACTIVE", deletedAt: null } } },
        orderBy: { name: "asc" },
        select: { name: true, slug: true },
      }),
      prisma.category.findMany({
        where: { isActive: true, deletedAt: null, products: { some: { status: "ACTIVE", deletedAt: null } } },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { name: true, slug: true },
      }),
      prisma.$queryRaw<{ min: number; max: number }[]>`
        SELECT COALESCE(MIN(COALESCE("discountPrice", price)), 0)::int AS min,
               COALESCE(MAX(COALESCE("discountPrice", price)), 0)::int AS max
        FROM products WHERE status = 'ACTIVE' AND "deletedAt" IS NULL
      `,
    ]);
    return {
      brands,
      categories,
      priceMin: bounds[0]?.min ?? 0,
      priceMax: bounds[0]?.max ?? 0,
    };
  },
  ["catalog-facets"],
  { revalidate: 120 },
);
