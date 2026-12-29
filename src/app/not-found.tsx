import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-16">
      <div className="w-full max-w-md rounded-card border border-line bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
          <Compass className="size-6" aria-hidden />
        </span>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-brand-600">Error 404</p>
        <h1 className="mt-2 font-heading text-2xl font-bold text-navy-900">This page could not be found</h1>
        <p className="mt-2 text-sm text-muted">
          The link may be broken or the product may have been removed. Try the catalog or head back to the home page.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/products"
            className="inline-flex h-10 items-center rounded-control bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600"
          >
            Browse products
          </Link>
          <Link
            href="/"
            className="inline-flex h-10 items-center rounded-control border border-line bg-white px-4 text-sm font-semibold text-navy-900 hover:bg-surface"
          >
            Go to home
          </Link>
        </div>
      </div>
    </main>
  );
}
