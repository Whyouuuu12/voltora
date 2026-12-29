import Link from "next/link";
import { SlidersHorizontal, X } from "lucide-react";
import { CATALOG_SORTS, queryCatalog, type CatalogFilters, type CatalogSort } from "@/lib/catalog";
import { getFilterFacets } from "@/lib/facets";
import { buildQuery, formatIDR } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";
import { ProductCard } from "@/components/shop/product-card";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "All products",
  description: "Browse laptops, smartphones, monitors, components, printers, networking and accessories at Voltora.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function toNumber(value: string): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export default async function ProductsPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const q = one(sp.q);
  const category = one(sp.category);
  const brand = one(sp.brand);
  const minPrice = toNumber(one(sp.minPrice));
  const maxPrice = toNumber(one(sp.maxPrice));
  const minRating = toNumber(one(sp.minRating));
  const availabilityRaw = one(sp.availability);
  const availability = availabilityRaw === "in_stock" || availabilityRaw === "out_of_stock" ? availabilityRaw : undefined;
  const deals = one(sp.deals) === "1" || one(sp.featured) === "1" ? true : undefined;
  const featured = one(sp.featured) === "1" ? true : undefined;
  const sortRaw = one(sp.sort);
  const sort = CATALOG_SORTS.some((s) => s.value === sortRaw) ? (sortRaw as CatalogSort) : undefined;
  const page = Math.max(1, Number.parseInt(one(sp.page) || "1", 10) || 1);

  const filters: CatalogFilters = { q, category, brand, minPrice, maxPrice, minRating, availability, deals, featured, sort, page, perPage: 12 };
  const [result, facets] = await Promise.all([queryCatalog(filters), getFilterFacets()]);

  const activeCategory = facets.categories.find((c) => c.slug === category);
  const activeBrand = facets.brands.find((b) => b.slug === brand);
  const activeSort = sort ?? (q ? "relevance" : "relevance");
  const hasFilters = Boolean(q || category || brand || minPrice != null || maxPrice != null || minRating || availability || deals || featured);

  const queryFor = (overrides: Record<string, string | undefined>) =>
    buildQuery({
      q: q || undefined,
      category: category || undefined,
      brand: brand || undefined,
      minPrice: minPrice != null ? String(minPrice) : undefined,
      maxPrice: maxPrice != null ? String(maxPrice) : undefined,
      minRating: minRating ? String(minRating) : undefined,
      availability,
      deals: one(sp.deals) === "1" ? "1" : undefined,
      featured: one(sp.featured) === "1" ? "1" : undefined,
      sort: sort || undefined,
      ...overrides,
    });

  const heading = q
    ? `Search results for “${q}”`
    : activeCategory
      ? activeCategory.name
      : activeBrand
        ? `${activeBrand.name} products`
        : one(sp.deals) === "1"
          ? "Deals"
          : one(sp.featured) === "1"
            ? "Featured products"
            : "All products";

  const filterForm = (
    <form method="get" action="/products" className="space-y-5">
      {q && <input type="hidden" name="q" value={q} />}
      {one(sp.deals) === "1" && <input type="hidden" name="deals" value="1" />}
      {one(sp.featured) === "1" && <input type="hidden" name="featured" value="1" />}
      <div>
        <h3 className="mb-2 text-sm font-semibold text-navy-900">Category</h3>
        <div className="space-y-1.5">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
            <input type="radio" name="category" value="" defaultChecked={!category} className="accent-brand-500" />
            All categories
          </label>
          {facets.categories.map((c) => (
            <label key={c.slug} className="flex cursor-pointer items-center gap-2 text-sm text-ink">
              <input type="radio" name="category" value={c.slug} defaultChecked={category === c.slug} className="accent-brand-500" />
              {c.name}
            </label>
          ))}
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-navy-900">Brand</h3>
        <Select name="brand" defaultValue={brand} aria-label="Brand">
          <option value="">All brands</option>
          {facets.brands.map((b) => (
            <option key={b.slug} value={b.slug}>
              {b.name}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-navy-900">Price (IDR)</h3>
        <div className="flex items-center gap-2">
          <Input type="number" name="minPrice" min={0} step={10000} placeholder={String(facets.priceMin)} defaultValue={minPrice ?? ""} aria-label="Minimum price" />
          <span className="text-muted">–</span>
          <Input type="number" name="maxPrice" min={0} step={10000} placeholder={String(facets.priceMax)} defaultValue={maxPrice ?? ""} aria-label="Maximum price" />
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-navy-900">Customer rating</h3>
        <Select name="minRating" defaultValue={minRating ? String(minRating) : ""} aria-label="Minimum rating">
          <option value="">Any rating</option>
          <option value="4">4 stars and up</option>
          <option value="3">3 stars and up</option>
          <option value="2">2 stars and up</option>
        </Select>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-navy-900">Availability</h3>
        <Select name="availability" defaultValue={availability ?? ""} aria-label="Availability">
          <option value="">All products</option>
          <option value="in_stock">In stock only</option>
          <option value="out_of_stock">Out of stock</option>
        </Select>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">
          Apply filters
        </Button>
        {hasFilters && (
          <Button asChild type="button" size="sm" variant="outline">
            <Link href="/products">Clear all</Link>
          </Button>
        )}
      </div>
    </form>
  );

  return (
    <div className="container-page py-8">
      <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-1.5 text-sm text-muted">
        <Link href="/" className="hover:text-brand-600">Home</Link>
        <span aria-hidden>/</span>
        <Link href="/products" className="hover:text-brand-600">Products</Link>
        {activeCategory && (
          <>
            <span aria-hidden>/</span>
            <span className="text-navy-900">{activeCategory.name}</span>
          </>
        )}
      </nav>

      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{heading}</h1>
          <p className="mt-1 text-sm text-muted">
            {result.total === 0
              ? "No products found"
              : `Showing ${(result.page - 1) * result.perPage + 1}–${Math.min(result.page * result.perPage, result.total)} of ${result.total} product${result.total === 1 ? "" : "s"}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasFilters && (
            <Button asChild variant="ghost" size="sm">
              <Link href="/products">
                <X aria-hidden /> Clear filters
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[250px_1fr]">
        <aside>
          <details className="rounded-card border border-line bg-white lg:hidden" open={false}>
            <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-semibold text-navy-900">
              <SlidersHorizontal className="size-4" aria-hidden /> Filters
            </summary>
            <div className="border-t border-line p-4">{filterForm}</div>
          </details>
          <div className="hidden rounded-card border border-line bg-white p-5 lg:block">
            <h2 className="mb-4 flex items-center gap-2 font-heading text-base font-semibold">
              <SlidersHorizontal className="size-4 text-brand-500" aria-hidden /> Filters
            </h2>
            {filterForm}
          </div>
        </aside>

        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">
              Price range in catalog: {formatIDR(facets.priceMin)} – {formatIDR(facets.priceMax)}
            </p>
            <form method="get" action="/products" className="flex items-center gap-2">
              {Object.entries({
                q: q || undefined,
                category: category || undefined,
                brand: brand || undefined,
                minPrice: minPrice != null ? String(minPrice) : undefined,
                maxPrice: maxPrice != null ? String(maxPrice) : undefined,
                minRating: minRating ? String(minRating) : undefined,
                availability,
                deals: one(sp.deals) === "1" ? "1" : undefined,
                featured: one(sp.featured) === "1" ? "1" : undefined,
              }).map(([key, value]) =>
                value ? <input key={key} type="hidden" name={key} value={value} /> : null,
              )}
              <label htmlFor="sort" className="text-sm font-medium text-navy-900">
                Sort
              </label>
              <Select id="sort" name="sort" defaultValue={activeSort} className="h-9 w-44 text-sm">
                {CATALOG_SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
              <Button type="submit" size="sm" variant="outline">
                Go
              </Button>
            </form>
          </div>

          {result.items.length === 0 ? (
            <EmptyState
              title="No products match your filters"
              description="Try a different search term or clear some filters to see more products."
              action={
                <Button asChild>
                  <Link href="/products">Browse all products</Link>
                </Button>
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                {result.items.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              <Pagination
                page={result.page}
                totalPages={result.totalPages}
                buildHref={(p) => `/products${queryFor({ page: p > 1 ? String(p) : undefined })}`}
                className="mt-8"
              />
            </>
          )}
          <p className="mt-6 text-xs text-muted">Product images are sample illustrations of catalog items.</p>
        </div>
      </div>
    </div>
  );
}
