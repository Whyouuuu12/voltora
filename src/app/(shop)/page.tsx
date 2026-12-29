import Link from "next/link";
import { ArrowRight, BadgeCheck, CreditCard, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import { getActiveBrandsWithCounts, getActiveCategoriesWithCounts, queryCatalog } from "@/lib/catalog";
import { Button } from "@/components/ui/button";
import { ProductCard } from "@/components/shop/product-card";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [featured, deals, popular, categories, brands] = await Promise.all([
    queryCatalog({ featured: true, perPage: 8, sort: "relevance" }),
    queryCatalog({ deals: true, perPage: 4, sort: "newest" }),
    queryCatalog({ sort: "popular", perPage: 4 }),
    getActiveCategoriesWithCounts(),
    getActiveBrandsWithCounts(),
  ]);

  const heroProducts = featured.items.slice(0, 3);

  return (
    <>
      <section className="bg-navy-900 text-white">
        <div className="container-page grid items-center gap-10 py-14 lg:grid-cols-[1.05fr_0.95fr] lg:py-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-md bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-navy-100">
              Voltora electronics store
            </p>
            <h1 className="mt-5 font-heading text-4xl font-extrabold leading-[1.1] text-white sm:text-5xl">
              Electronics for work, study, and play.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-navy-100/85">
              Laptops, smartphones, monitors, components and accessories from the brands you know — with clear pricing in rupiah,
              tracked delivery across Indonesia, and a 14-day return window.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/products">
                  Shop all products <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="border-white/25 bg-transparent text-white hover:border-white hover:bg-white/10">
                <Link href="/products?deals=1">Browse deals</Link>
              </Button>
            </div>
            <dl className="mt-10 grid max-w-xl grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              <div className="flex items-start gap-2">
                <Truck className="mt-0.5 size-4 shrink-0 text-brand-200" aria-hidden />
                <div>
                  <dt className="font-semibold text-white">Tracked delivery</dt>
                  <dd className="text-navy-100/70">Regular, express or same day</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <RotateCcw className="mt-0.5 size-4 shrink-0 text-brand-200" aria-hidden />
                <div>
                  <dt className="font-semibold text-white">14-day returns</dt>
                  <dd className="text-navy-100/70">Simple return requests online</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-200" aria-hidden />
                <div>
                  <dt className="font-semibold text-white">Secure payments</dt>
                  <dd className="text-navy-100/70">VA, e-wallet, QRIS and card</dd>
                </div>
              </div>
            </dl>
          </div>

          <div className="relative">
            {heroProducts.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                {heroProducts.map((product, index) => (
                  <Link
                    key={product.id}
                    href={`/products/${product.slug}`}
                    className={`group overflow-hidden rounded-card border border-white/10 bg-white text-navy-900 shadow-xl transition-transform hover:-translate-y-0.5 ${
                      index === 0 ? "col-span-2" : ""
                    }`}
                  >
                    {product.imageUrl && (
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        width={index === 0 ? 720 : 360}
                        height={index === 0 ? 360 : 270}
                        className={`w-full bg-brand-50 object-cover ${index === 0 ? "aspect-[2/1]" : "aspect-[4/3]"}`}
                      />
                    )}
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{product.name}</p>
                        <p className="text-xs text-muted">{product.brandName}</p>
                      </div>
                      <ArrowRight className="size-4 shrink-0 text-brand-500 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="rounded-card border border-white/15 bg-white/5 p-8 text-sm text-navy-100">
                Products will appear here once the catalog is seeded.
              </div>
            )}
            <p className="mt-3 text-xs text-navy-100/60">Product images are sample illustrations of the catalog items.</p>
          </div>
        </div>
      </section>

      <section className="container-page py-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold">Shop by category</h2>
            <p className="mt-1 text-sm text-muted">Find the right section for what you need.</p>
          </div>
          <Link href="/products" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
            All products <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {categories.map((category) => (
            <Link
              key={category.id}
              href={`/products?category=${category.slug}`}
              className="group overflow-hidden rounded-card border border-line bg-white transition-shadow hover:shadow-md"
            >
              {category.imageUrl && (
                <img
                  src={category.imageUrl}
                  alt={`${category.name} sample illustration`}
                  width={400}
                  height={260}
                  loading="lazy"
                  className="aspect-[4/3] w-full bg-brand-50 object-cover"
                />
              )}
              <div className="p-3">
                <p className="text-sm font-semibold text-navy-900 group-hover:text-brand-600">{category.name}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {category.productCount} product{category.productCount === 1 ? "" : "s"}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {featured.items.length > 0 && (
        <section className="container-page pb-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold">Featured products</h2>
              <p className="mt-1 text-sm text-muted">Chosen by our team as strong picks in their category.</p>
            </div>
            <Link href="/products" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
              View all products <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {featured.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      <section className="bg-surface py-12">
        <div className="container-page">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold">Current deals</h2>
              <p className="mt-1 text-sm text-muted">Products with a lower price than their regular list price.</p>
            </div>
            <Link href="/products?deals=1" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
              All deals <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          {deals.items.length > 0 ? (
            <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
              {deals.items.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          ) : (
            <p className="mt-6 rounded-card border border-line bg-white px-5 py-6 text-sm text-muted">
              No discounted products right now. Check back soon.
            </p>
          )}
        </div>
      </section>

      {popular.items.length > 0 && (
        <section className="container-page py-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold">Popular right now</h2>
              <p className="mt-1 text-sm text-muted">Ranked by units sold in paid and completed orders.</p>
            </div>
            <Link href="/products?sort=popular" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
              See ranking <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            {popular.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      <section className="container-page pb-12">
        <div className="grid gap-4 rounded-card border border-line bg-white p-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: BadgeCheck, title: "Genuine products", text: "Sourced through official distributors with manufacturer warranty." },
            { icon: Truck, title: "Delivery you can track", text: "Choose regular, express or same-day delivery in Greater Jakarta." },
            { icon: RotateCcw, title: "14-day returns", text: "Request a return from your order page and track its status." },
            { icon: CreditCard, title: "Flexible payment", text: "Virtual accounts, e-wallets, QRIS and cards through Midtrans." },
          ].map((item) => (
            <div key={item.title}>
              <span className="inline-flex size-10 items-center justify-center rounded-control bg-brand-50 text-brand-600">
                <item.icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-3 text-base font-semibold">{item.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      {brands.length > 0 && (
        <section className="container-page pb-4">
          <h2 className="text-lg font-bold">Brands we carry</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {brands.map((brand) => (
              <Link
                key={brand.id}
                href={`/products?brand=${brand.slug}`}
                className="rounded-control border border-line bg-white px-3 py-1.5 text-sm font-medium text-navy-900 hover:border-brand-500 hover:text-brand-600"
              >
                {brand.name}
                <span className="ml-1.5 text-xs text-muted">{brand.productCount}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
