import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PackageCheck, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { queryCatalog } from "@/lib/catalog";
import { getActiveShippingMethods } from "@/lib/shipping";
import { discountPercent, effectivePrice } from "@/lib/pricing";
import { formatDate, formatIDR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ProductCard } from "@/components/shop/product-card";
import { ProductGallery } from "@/components/shop/product-gallery";
import { ProductPurchase } from "@/components/shop/product-purchase";
import { Stars } from "@/components/shop/stars";
import { WishlistButton } from "@/components/shop/wishlist-button";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;

async function loadProduct(slug: string) {
  return prisma.product.findFirst({
    where: {
      slug,
      status: "ACTIVE",
      deletedAt: null,
      category: { isActive: true, deletedAt: null },
      brand: { isActive: true, deletedAt: null },
    },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      brand: { select: { id: true, name: true, slug: true } },
      images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      specifications: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] },
      inventory: { select: { quantity: true, reserved: true } },
    },
  });
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const product = await loadProduct(slug);
  if (!product) return { title: "Product not found" };
  const price = effectivePrice(product.price, product.discountPrice);
  return {
    title: product.name,
    description: product.shortDescription ?? `${product.brand.name} ${product.name} at Voltora for ${formatIDR(price)}.`,
    openGraph: {
      title: product.name,
      description: product.shortDescription ?? product.name,
      images: product.images[0] ? [{ url: product.images[0]!.url }] : undefined,
    },
  };
}

function maskedName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0]!;
  return `${parts[0]} ${parts[parts.length - 1]![0]!.toUpperCase()}.`;
}

export default async function ProductDetailPage({ params }: { params: Params }) {
  const { slug } = await params;
  const product = await loadProduct(slug);
  if (!product) notFound();

  const [user, ratingGroups, soldAgg, reviews, shippingMethods, related] = await Promise.all([
    getSessionUser(),
    prisma.review.groupBy({ by: ["rating"], where: { productId: product.id, status: "APPROVED" }, _count: { _all: true } }),
    prisma.orderItem.aggregate({
      _sum: { quantity: true },
      where: { productId: product.id, order: { status: { in: ["PAID", "PROCESSING", "PACKED", "SHIPPED", "DELIVERED", "COMPLETED"] } } },
    }),
    prisma.review.findMany({
      where: { productId: product.id, status: "APPROVED" },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { user: { select: { name: true } } },
    }),
    getActiveShippingMethods(),
    queryCatalog({ category: product.category.slug, perPage: 5, sort: "relevance" }),
  ]);

  const wishlistItem = user
    ? await prisma.wishlistItem.findFirst({ where: { productId: product.id, wishlist: { userId: user.id } }, select: { id: true } })
    : null;

  const price = effectivePrice(product.price, product.discountPrice);
  const percent = discountPercent(product.price, product.discountPrice);
  const available = product.inventory ? Math.max(0, product.inventory.quantity - product.inventory.reserved) : 0;
  const reviewCount = ratingGroups.reduce((sum, g) => sum + g._count._all, 0);
  const ratingSum = ratingGroups.reduce((sum, g) => sum + g.rating * g._count._all, 0);
  const avgRating = reviewCount > 0 ? ratingSum / reviewCount : 0;
  const soldCount = soldAgg._sum.quantity ?? 0;
  const cheapestShipping = shippingMethods.reduce<(typeof shippingMethods)[number] | null>((best, m) => (!best || m.cost < best.cost ? m : best), null);
  const relatedItems = related.items.filter((item) => item.id !== product.id).slice(0, 4);
  const distribution = [5, 4, 3, 2, 1].map((stars) => {
    const count = ratingGroups.find((g) => g.rating === stars)?._count._all ?? 0;
    return { stars, count, percent: reviewCount > 0 ? Math.round((count / reviewCount) * 100) : 0 };
  });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    sku: product.sku,
    description: product.shortDescription ?? product.description.slice(0, 200),
    brand: { "@type": "Brand", name: product.brand.name },
    category: product.category.name,
    offers: {
      "@type": "Offer",
      priceCurrency: "IDR",
      price,
      availability: available > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
    ...(reviewCount > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: avgRating.toFixed(1), reviewCount } } : {}),
  };

  return (
    <div className="container-page py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-sm text-muted">
        <Link href="/" className="hover:text-brand-600">Home</Link>
        <span aria-hidden>/</span>
        <Link href="/products" className="hover:text-brand-600">Products</Link>
        <span aria-hidden>/</span>
        <Link href={`/products?category=${product.category.slug}`} className="hover:text-brand-600">{product.category.name}</Link>
        <span aria-hidden>/</span>
        <span className="truncate text-navy-900">{product.name}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <ProductGallery images={product.images.map((image) => ({ url: image.url, alt: image.alt ?? product.name }))} name={product.name} />

        <div>
          <Link href={`/products?brand=${product.brand.slug}`} className="text-sm font-semibold uppercase tracking-wide text-brand-600 hover:underline">
            {product.brand.name}
          </Link>
          <h1 className="mt-1 font-heading text-2xl font-extrabold leading-tight sm:text-3xl">{product.name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <Stars rating={avgRating} count={reviewCount} size="md" />
            <a href="#reviews" className="text-muted hover:text-brand-600">
              {reviewCount > 0 ? `${reviewCount} review${reviewCount === 1 ? "" : "s"}` : "No reviews yet"}
            </a>
            {soldCount > 0 && <span className="text-muted">{soldCount} sold</span>}
          </div>

          <div className="mt-5 rounded-card border border-line bg-surface px-4 py-4">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-heading text-3xl font-extrabold text-navy-900">{formatIDR(price)}</span>
              {percent > 0 && product.discountPrice != null && (
                <>
                  <span className="text-sm text-muted line-through">{formatIDR(product.price)}</span>
                  <Badge tone="danger">-{percent}%</Badge>
                </>
              )}
            </div>
            <p className="mt-1 text-xs text-muted">Price includes applicable taxes at checkout. {percent > 0 ? "Discount already applied." : ""}</p>
          </div>

          {product.shortDescription && <p className="mt-4 text-sm leading-relaxed text-ink/90">{product.shortDescription}</p>}

          <div className="mt-4 flex items-center gap-2 text-sm">
            {available > 5 && <Badge tone="success">In stock</Badge>}
            {available > 0 && available <= 5 && <Badge tone="warning">Only {available} left in stock</Badge>}
            {available <= 0 && <Badge tone="danger">Out of stock</Badge>}
            <span className="text-muted">SKU {product.sku}</span>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <ProductPurchase productId={product.id} available={available} />
            <WishlistButton productId={product.id} initialSaved={Boolean(wishlistItem)} isLoggedIn={Boolean(user)} />
          </div>

          <ul className="mt-6 grid gap-2.5 text-sm sm:grid-cols-2">
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-500" aria-hidden />
              <span>
                <span className="font-medium">{product.warrantyMonths}-month warranty</span>
                {product.warrantyInfo ? <span className="block text-xs text-muted">{product.warrantyInfo}</span> : null}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Truck className="mt-0.5 size-4 shrink-0 text-brand-500" aria-hidden />
              <span>
                <span className="font-medium">Tracked delivery</span>
                <span className="block text-xs text-muted">
                  {cheapestShipping
                    ? `${cheapestShipping.name} from ${formatIDR(cheapestShipping.cost)} (${cheapestShipping.etaMinDays}–${cheapestShipping.etaMaxDays} days)`
                    : "Calculated at checkout"}
                </span>
              </span>
            </li>
            <li className="flex items-start gap-2">
              <RotateCcw className="mt-0.5 size-4 shrink-0 text-brand-500" aria-hidden />
              <span>
                <span className="font-medium">14-day returns</span>
                <span className="block text-xs text-muted">Request a return from your delivered order</span>
              </span>
            </li>
            <li className="flex items-start gap-2">
              <PackageCheck className="mt-0.5 size-4 shrink-0 text-brand-500" aria-hidden />
              <span>
                <span className="font-medium">Secure payment</span>
                <span className="block text-xs text-muted">Virtual account, e-wallet, QRIS or card</span>
              </span>
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-12 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <section>
          <h2 className="text-xl font-bold">Product description</h2>
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink/90">
            {product.description.split(/\n+/).map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))}
          </div>
        </section>
        <section>
          <h2 className="text-xl font-bold">Specifications</h2>
          {product.specifications.length > 0 ? (
            <dl className="mt-3 overflow-hidden rounded-card border border-line">
              {product.specifications.map((spec, index) => (
                <div key={spec.id} className={`grid grid-cols-[minmax(110px,38%)_1fr] gap-3 px-4 py-2.5 text-sm ${index % 2 === 0 ? "bg-white" : "bg-surface"}`}>
                  <dt className="font-medium text-muted">{spec.name}</dt>
                  <dd className="text-ink">{spec.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-3 text-sm text-muted">No specifications listed for this product.</p>
          )}
        </section>
      </div>

      <section id="reviews" className="mt-12 scroll-mt-24">
        <h2 className="text-xl font-bold">Customer reviews</h2>
        {reviewCount === 0 ? (
          <Alert tone="info" className="mt-3">
            No reviews yet. Reviews can only be written by customers after their order is delivered.
          </Alert>
        ) : (
          <div className="mt-4 grid gap-8 lg:grid-cols-[280px_1fr]">
            <div className="h-fit rounded-card border border-line bg-surface p-5">
              <p className="font-heading text-4xl font-extrabold text-navy-900">{avgRating.toFixed(1)}</p>
              <Stars rating={avgRating} count={reviewCount} size="md" className="mt-2" />
              <ul className="mt-4 space-y-2">
                {distribution.map((row) => (
                  <li key={row.stars} className="flex items-center gap-2 text-xs text-muted">
                    <span className="w-10 shrink-0">{row.stars} star</span>
                    <span className="h-2 flex-1 overflow-hidden rounded bg-line">
                      <span className="block h-full rounded bg-amber-400" style={{ width: `${row.percent}%` }} />
                    </span>
                    <span className="w-6 shrink-0 text-right">{row.count}</span>
                  </li>
                ))}
              </ul>
            </div>
            <ul className="space-y-4">
              {reviews.map((review) => (
                <li key={review.id} className="rounded-card border border-line bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex size-8 items-center justify-center rounded-full bg-navy-100 text-xs font-bold text-navy-900">
                        {review.user.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-navy-900">{maskedName(review.user.name)}</p>
                        <p className="text-xs text-muted">{formatDate(review.createdAt)}</p>
                      </div>
                    </div>
                    {review.isVerifiedPurchase && <Badge tone="success">Verified purchase</Badge>}
                  </div>
                  <Stars rating={review.rating} className="mt-3" />
                  {review.title && <p className="mt-2 text-sm font-semibold text-navy-900">{review.title}</p>}
                  <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink/90">{review.comment}</p>
                  {review.adminReply && (
                    <div className="mt-3 rounded-control border border-line bg-surface px-4 py-3 text-sm">
                      <p className="font-semibold text-navy-900">Voltora response</p>
                      <p className="mt-1 text-ink/90">{review.adminReply}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {relatedItems.length > 0 && (
        <section className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-xl font-bold">More in {product.category.name}</h2>
            <Link href={`/products?category=${product.category.slug}`} className="text-sm font-semibold text-brand-600 hover:underline">
              View category
            </Link>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {relatedItems.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
