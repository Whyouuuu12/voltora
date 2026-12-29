"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  ShieldCheck,
  ShoppingCart,
  User,
  X,
  Zap,
} from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatIDR } from "@/lib/utils";

interface HeaderUser {
  name: string;
  email: string;
  isStaff: boolean;
  isStaffVerified: boolean;
}

interface SearchSuggestion {
  id: string;
  name: string;
  slug: string;
  price: number;
  discountPrice: number | null;
  imageUrl: string | null;
  brandName: string;
}

export function HeaderClient({
  user,
  categories,
  cartCount,
  storeEmail,
  storeName,
}: {
  user: HeaderUser | null;
  categories: { name: string; slug: string }[];
  cartCount: number;
  storeEmail: string;
  storeName: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const [loggingOut, startLogout] = useTransition();

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        if (!res.ok) throw new Error("search failed");
        const data = (await res.json()) as { items?: SearchSuggestion[] };
        setSuggestions(data.items ?? []);
        setOpen(true);
      } catch (error) {
        if ((error as Error).name !== "AbortError") setSuggestions([]);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const term = query.trim();
    setOpen(false);
    setMobileOpen(false);
    router.push(term ? `/products?q=${encodeURIComponent(term)}` : "/products");
  };

  const handleLogout = () => {
    startLogout(async () => {
      try {
        await logoutAction();
      } catch {
        toast.error("Could not sign out. Please try again.");
      }
    });
  };

  const searchBox = (
    <div ref={boxRef} className="relative w-full">
      <form onSubmit={submitSearch} role="search" className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => query.trim().length >= 2 && setOpen(true)}
          placeholder="Search products, brands or SKU"
          aria-label="Search products"
          className="h-10 w-full rounded-control border border-line bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted/80 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        />
      </form>
      {open && query.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-card border border-line bg-white shadow-xl">
          {loading && suggestions.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">Searching...</p>
          ) : suggestions.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">No products match &ldquo;{query.trim()}&rdquo;.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto py-1">
              {suggestions.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/products/${item.slug}`}
                    onClick={() => {
                      setOpen(false);
                      setMobileOpen(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-surface"
                  >
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt="" width={40} height={40} className="size-10 rounded-md border border-line bg-brand-50 object-cover" />
                    ) : (
                      <span className="size-10 rounded-md border border-line bg-surface" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-navy-900">{item.name}</span>
                      <span className="block text-xs text-muted">{item.brandName}</span>
                    </span>
                    <span className="text-sm font-semibold text-navy-900">{formatIDR(item.discountPrice ?? item.price)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setMobileOpen(false);
              router.push(`/products?q=${encodeURIComponent(query.trim())}`);
            }}
            className="block w-full border-t border-line bg-surface px-4 py-2.5 text-left text-sm font-semibold text-brand-600 hover:bg-brand-50"
          >
            View all results for &ldquo;{query.trim()}&rdquo;
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="bg-navy-900 text-navy-100">
        <div className="container-page flex h-9 items-center justify-between gap-4 text-xs">
          <p className="truncate">Genuine products · 14-day returns · Delivery across Indonesia</p>
          <p className="hidden shrink-0 sm:block">
            Need help?{" "}
            <a href={`mailto:${storeEmail}`} className="font-medium text-white underline-offset-2 hover:underline">
              {storeEmail}
            </a>
          </p>
        </div>
      </div>

      <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
        <div className="container-page flex h-16 items-center gap-3 lg:gap-6">
          <button
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-control text-navy-900 hover:bg-surface lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>

          <Link href="/" className="flex shrink-0 items-center gap-2" aria-label={`${storeName} home`}>
            <span className="inline-flex size-9 items-center justify-center rounded-control bg-brand-500 text-white">
              <Zap className="size-5" fill="currentColor" aria-hidden />
            </span>
            <span className="font-heading text-xl font-extrabold tracking-tight text-navy-900">{storeName}</span>
          </Link>

          <div className="hidden flex-1 md:block">{searchBox}</div>

          <nav className="ml-auto hidden items-center gap-1 lg:flex" aria-label="Main navigation">
            <Link href="/products" className="rounded-control px-3 py-2 text-sm font-medium text-navy-900 hover:bg-surface">
              All products
            </Link>
            <DropdownMenu>
              <DropdownMenuTrigger className="inline-flex items-center gap-1 rounded-control px-3 py-2 text-sm font-medium text-navy-900 outline-none hover:bg-surface">
                Categories <ChevronDown className="size-4 text-muted" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                {categories.map((category) => (
                  <DropdownMenuItem key={category.slug} asChild>
                    <Link href={`/products?category=${category.slug}`}>{category.name}</Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Link href="/products?deals=1" className="rounded-control px-3 py-2 text-sm font-medium text-navy-900 hover:bg-surface">
              Deals
            </Link>
            <Link href="/products?sort=popular" className="rounded-control px-3 py-2 text-sm font-medium text-navy-900 hover:bg-surface">
              Popular
            </Link>
          </nav>

          <div className="ml-auto flex items-center gap-1 lg:ml-0">
            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="inline-flex h-10 items-center gap-2 rounded-control px-2 text-sm font-medium text-navy-900 outline-none hover:bg-surface"
                  aria-label="Account menu"
                >
                  <span className="inline-flex size-8 items-center justify-center rounded-full bg-navy-100 font-heading text-xs font-bold text-navy-900">
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden max-w-24 truncate xl:inline">{user.name.split(" ")[0]}</span>
                  <ChevronDown className="hidden size-4 text-muted xl:block" aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-60">
                  <DropdownMenuLabel>
                    <span className="block truncate text-sm font-semibold text-navy-900">{user.name}</span>
                    <span className="block truncate">{user.email}</span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {user.isStaff && user.isStaffVerified && (
                    <DropdownMenuItem asChild>
                      <Link href="/admin">
                        <LayoutDashboard aria-hidden /> Admin dashboard
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem asChild>
                    <Link href="/account">
                      <User aria-hidden /> My account
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/account/orders">
                      <Package aria-hidden /> My orders
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/account/security">
                      <ShieldCheck aria-hidden /> Security
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={handleLogout} className="text-danger data-[highlighted]:bg-danger-bg">
                    <LogOut aria-hidden /> {loggingOut ? "Signing out..." : "Sign out"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-10 items-center gap-2 rounded-control px-3 text-sm font-medium text-navy-900 hover:bg-surface"
              >
                <User className="size-5" aria-hidden />
                <span className="hidden sm:inline">Sign in</span>
              </Link>
            )}

            <Link
              href="/cart"
              className="relative inline-flex h-10 items-center gap-2 rounded-control px-3 text-sm font-medium text-navy-900 hover:bg-surface"
              aria-label={`Cart, ${cartCount} item${cartCount === 1 ? "" : "s"}`}
            >
              <ShoppingCart className="size-5" aria-hidden />
              <span className="hidden sm:inline">Cart</span>
              {cartCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1 text-[11px] font-bold leading-none text-white">
                  {cartCount > 99 ? "99+" : cartCount}
                </span>
              )}
            </Link>
          </div>
        </div>
        <div className="container-page pb-3 md:hidden">{searchBox}</div>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-navy-950/50" onClick={() => setMobileOpen(false)} aria-hidden />
          <div className="absolute inset-y-0 left-0 flex w-80 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-line px-4">
              <span className="font-heading text-lg font-extrabold text-navy-900">{storeName}</span>
              <button
                type="button"
                className="inline-flex size-9 items-center justify-center rounded-control hover:bg-surface"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
              >
                <X className="size-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-4 py-4" aria-label="Mobile navigation">
              <div className="space-y-1">
                <Link href="/products" onClick={() => setMobileOpen(false)} className="block rounded-control px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-surface">
                  All products
                </Link>
                <Link href="/products?deals=1" onClick={() => setMobileOpen(false)} className="block rounded-control px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-surface">
                  Deals
                </Link>
                <Link href="/products?sort=popular" onClick={() => setMobileOpen(false)} className="block rounded-control px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-surface">
                  Popular
                </Link>
              </div>
              <p className="mt-5 px-3 text-xs font-semibold uppercase tracking-wide text-muted">Categories</p>
              <div className="mt-1 space-y-1">
                {categories.map((category) => (
                  <Link
                    key={category.slug}
                    href={`/products?category=${category.slug}`}
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-control px-3 py-2 text-sm text-navy-900 hover:bg-surface"
                  >
                    {category.name}
                  </Link>
                ))}
              </div>
            </nav>
            <div className="border-t border-line p-4">
              {user ? (
                <div className="space-y-2">
                  <p className="px-1 text-sm font-semibold text-navy-900">{user.name}</p>
                  <Link href="/account" onClick={() => setMobileOpen(false)} className="block rounded-control px-3 py-2 text-sm hover:bg-surface">
                    My account
                  </Link>
                  {user.isStaff && user.isStaffVerified && (
                    <Link href="/admin" onClick={() => setMobileOpen(false)} className="block rounded-control px-3 py-2 text-sm hover:bg-surface">
                      Admin dashboard
                    </Link>
                  )}
                </div>
              ) : (
                <Button asChild className="w-full">
                  <Link href="/login" onClick={() => setMobileOpen(false)}>
                    Sign in
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
