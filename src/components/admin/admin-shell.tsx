"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Boxes,
  ClipboardList,
  ExternalLink,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Star,
  Tags,
  TicketPercent,
  Users,
  Warehouse,
  X,
  type LucideIcon,
} from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { cn } from "@/lib/utils";
import { ActionButton } from "@/components/ui/action-button";

type NavItem = { href: string; label: string; icon: LucideIcon; permissions: string[] };

const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Overview", items: [{ href: "/admin", label: "Dashboard", icon: LayoutDashboard, permissions: ["dashboard.view"] }] },
  {
    group: "Catalog",
    items: [
      { href: "/admin/products", label: "Products", icon: Package, permissions: ["products.view"] },
      { href: "/admin/categories", label: "Categories", icon: FolderTree, permissions: ["categories.manage"] },
      { href: "/admin/brands", label: "Brands", icon: Tags, permissions: ["brands.manage"] },
      { href: "/admin/inventory", label: "Inventory", icon: Warehouse, permissions: ["inventory.view"] },
    ],
  },
  {
    group: "Sales",
    items: [
      { href: "/admin/orders", label: "Orders", icon: ShoppingCart, permissions: ["orders.view"] },
      { href: "/admin/customers", label: "Customers", icon: Users, permissions: ["customers.view"] },
      { href: "/admin/coupons", label: "Coupons", icon: TicketPercent, permissions: ["coupons.view"] },
      { href: "/admin/reviews", label: "Reviews", icon: Star, permissions: ["reviews.moderate"] },
    ],
  },
  {
    group: "Insights & system",
    items: [
      { href: "/admin/reports", label: "Reports", icon: BarChart3, permissions: ["reports.view"] },
      { href: "/admin/settings", label: "Settings", icon: Settings, permissions: ["settings.view"] },
      { href: "/admin/users", label: "Staff & roles", icon: ShieldCheck, permissions: ["users.manage"] },
      { href: "/admin/audit", label: "Audit log", icon: ClipboardList, permissions: ["audit.view"] },
    ],
  },
];

export function AdminShell({
  user,
  permissions,
  children,
}: {
  user: { name: string; email: string; roles: string[] };
  permissions: string[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const groups = NAV.map((group) => ({
    group: group.group,
    items: group.items.filter((item) => item.permissions.some((p) => permissions.includes(p))),
  })).filter((g) => g.items.length > 0);

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2 border-b border-line px-5">
        <span className="inline-flex size-8 items-center justify-center rounded-control bg-brand-500 text-white">
          <Boxes className="size-4" aria-hidden />
        </span>
        <div className="leading-tight">
          <p className="font-heading text-sm font-extrabold text-navy-900">Voltora</p>
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">Admin</p>
        </div>
        <button type="button" className="ml-auto rounded-control p-1.5 text-muted hover:bg-surface lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation">
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Admin navigation">
        {groups.map((group) => (
          <div key={group.group}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">{group.group}</p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = item.href === "/admin" ? pathname === "/admin" : pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={cn(
                        "flex items-center gap-2.5 rounded-control px-3 py-2 text-sm font-medium transition-colors",
                        active ? "bg-brand-50 text-brand-700" : "text-ink/80 hover:bg-surface hover:text-navy-900",
                      )}
                      aria-current={active ? "page" : undefined}
                    >
                      <Icon className={cn("size-4", active ? "text-brand-600" : "text-muted")} aria-hidden />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-line px-3 py-3">
        <Link href="/" className="flex items-center gap-2 rounded-control px-3 py-2 text-sm font-medium text-muted hover:bg-surface hover:text-navy-900">
          <ExternalLink className="size-4" aria-hidden /> View storefront
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-white lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" className="absolute inset-0 bg-navy-900/40" aria-label="Close navigation overlay" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-64 border-r border-line bg-white shadow-xl">{sidebar}</aside>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-white/95 px-4 backdrop-blur sm:px-6">
          <button type="button" className="rounded-control p-2 text-navy-900 hover:bg-surface lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation">
            <Menu className="size-5" aria-hidden />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-navy-900">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.roles.map((r) => r.replace(/_/g, " ").toLowerCase()).join(", ")}</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/account" className="hidden rounded-control px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-surface hover:text-navy-900 sm:inline-flex">
              My account
            </Link>
            <ActionButton action={logoutAction} variant="ghost" size="sm">
              <LogOut className="size-4" aria-hidden /> Sign out
            </ActionButton>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
