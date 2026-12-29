import Link from "next/link";
import { Zap } from "lucide-react";
import { NewsletterForm } from "./newsletter-form";

export function SiteFooter({
  storeName,
  storeEmail,
  storePhone,
  storeAddress,
  categories,
}: {
  storeName: string;
  storeEmail: string;
  storePhone: string;
  storeAddress: string;
  categories: { name: string; slug: string }[];
}) {
  return (
    <footer className="mt-16 bg-navy-900 text-navy-100">
      <div className="container-page grid gap-10 py-12 md:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <Link href="/" className="inline-flex items-center gap-2" aria-label={`${storeName} home`}>
            <span className="inline-flex size-9 items-center justify-center rounded-control bg-brand-500 text-white">
              <Zap className="size-5" fill="currentColor" aria-hidden />
            </span>
            <span className="font-heading text-xl font-extrabold text-white">{storeName}</span>
          </Link>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-navy-100/80">
            Laptops, smartphones, monitors, components and accessories for work, study, and play. Delivered across Indonesia with
            tracked shipping and a 14-day return window.
          </p>
          <div className="mt-5 space-y-1 text-sm text-navy-100/80">
            <p>{storeAddress}</p>
            <p>
              <a href={`mailto:${storeEmail}`} className="hover:text-white">
                {storeEmail}
              </a>{" "}
              · {storePhone}
            </p>
          </div>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-white">Shop</h3>
          <ul className="mt-4 space-y-2 text-sm">
            <li><Link href="/products" className="hover:text-white">All products</Link></li>
            <li><Link href="/products?deals=1" className="hover:text-white">Deals</Link></li>
            <li><Link href="/products?sort=popular" className="hover:text-white">Popular</Link></li>
            <li><Link href="/products?sort=newest" className="hover:text-white">New arrivals</Link></li>
            <li><Link href="/cart" className="hover:text-white">Cart</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-white">Categories</h3>
          <ul className="mt-4 space-y-2 text-sm">
            {categories.slice(0, 6).map((category) => (
              <li key={category.slug}>
                <Link href={`/products?category=${category.slug}`} className="hover:text-white">
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-white">Help &amp; policies</h3>
          <ul className="mt-4 space-y-2 text-sm">
            <li><Link href="/policies/shipping" className="hover:text-white">Shipping</Link></li>
            <li><Link href="/policies/returns" className="hover:text-white">Returns &amp; refunds</Link></li>
            <li><Link href="/policies/warranty" className="hover:text-white">Warranty</Link></li>
            <li><Link href="/policies/privacy" className="hover:text-white">Privacy policy</Link></li>
            <li><Link href="/policies/terms" className="hover:text-white">Terms of service</Link></li>
          </ul>
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-white">Product updates</h3>
            <p className="mb-2 mt-1 text-xs text-navy-100/70">Occasional emails about new stock and offers. Unsubscribe at any time.</p>
            <NewsletterForm />
          </div>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-page flex flex-col justify-between gap-2 py-5 text-xs text-navy-100/70 sm:flex-row">
          <p>© {new Date().getFullYear()} {storeName}. All rights reserved.</p>
          <p>Payments: virtual account, e-wallet, QRIS and card · Prices in IDR</p>
        </div>
      </div>
    </footer>
  );
}
