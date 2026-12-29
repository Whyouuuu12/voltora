import Link from "next/link";
import { ImageOff } from "lucide-react";
import type { ProductCardData } from "@/lib/catalog";
import { discountPercent, effectivePrice } from "@/lib/pricing";
import { formatIDR } from "@/lib/utils";
import { AddToCartButton } from "./add-to-cart-button";
import { Stars } from "./stars";

export function ProductCard({ product }: { product: ProductCardData }) {
  const price = effectivePrice(product.price, product.discountPrice);
  const percent = discountPercent(product.price, product.discountPrice);
  const outOfStock = product.available <= 0;
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-card border border-line bg-white transition-shadow hover:shadow-md">
      <Link href={`/products/${product.slug}`} className="relative block aspect-[4/3] overflow-hidden bg-brand-50" aria-label={product.name}>
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            width={600}
            height={450}
            loading="lazy"
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <span className="flex size-full items-center justify-center text-muted">
            <ImageOff className="size-8" aria-hidden />
          </span>
        )}
        <span className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
          {percent > 0 && (
            <span className="rounded-md bg-brand-500 px-2 py-0.5 text-xs font-bold text-white shadow-sm">-{percent}%</span>
          )}
          {outOfStock && (
            <span className="rounded-md bg-navy-900/90 px-2 py-0.5 text-xs font-semibold text-white">Out of stock</span>
          )}
        </span>
      </Link>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{product.brandName}</p>
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-navy-900">
          <Link href={`/products/${product.slug}`} className="hover:text-brand-600">
            {product.name}
          </Link>
        </h3>
        <Stars rating={product.avgRating} count={product.reviewCount} />
        <div className="mt-1">
          {percent > 0 && product.discountPrice != null ? (
            <p className="flex flex-wrap items-baseline gap-2">
              <span className="font-heading text-lg font-bold text-navy-900">{formatIDR(price)}</span>
              <span className="text-xs text-muted line-through">{formatIDR(product.price)}</span>
            </p>
          ) : (
            <p className="font-heading text-lg font-bold text-navy-900">{formatIDR(price)}</p>
          )}
        </div>
        {!outOfStock && product.available <= 5 && (
          <p className="text-xs font-medium text-warning">Only {product.available} left in stock</p>
        )}
        <div className="mt-auto pt-3">
          <AddToCartButton productId={product.id} available={product.available} variant="card" className="w-full" />
        </div>
      </div>
    </article>
  );
}
