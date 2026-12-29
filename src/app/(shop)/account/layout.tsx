import Link from "next/link";
import { Bell, Heart, LayoutDashboard, MapPin, Package, ShieldCheck, User } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/types";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/account");
  const unread = await prisma.notification.count({ where: { userId: user.id, readAt: null } });
  const links = [
    { href: "/account", label: "Overview", icon: LayoutDashboard },
    { href: "/account/orders", label: "Orders", icon: Package },
    { href: "/account/addresses", label: "Addresses", icon: MapPin },
    { href: "/account/wishlist", label: "Wishlist", icon: Heart },
    { href: "/account/notifications", label: "Notifications", icon: Bell, badge: unread },
    { href: "/account/profile", label: "Profile", icon: User },
    { href: "/account/security", label: "Security", icon: ShieldCheck },
  ];
  return (
    <div className="container-page py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">My account</p>
          <h1 className="text-2xl font-bold sm:text-3xl">{user.name}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {user.roles.map((role) => (
            <span key={role} className="rounded-md bg-surface px-2 py-1 text-xs font-medium text-muted ring-1 ring-line">
              {ROLE_LABELS[role] ?? role}
            </span>
          ))}
          {user.isStaff && user.twoFactorVerified && (
            <Link href="/admin" className="rounded-control bg-navy-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-navy-800">
              Admin dashboard
            </Link>
          )}
        </div>
      </div>
      <div className="grid gap-8 lg:grid-cols-[230px_1fr]">
        <aside>
          <nav aria-label="Account navigation" className="hide-scrollbar flex gap-1 overflow-x-auto rounded-card border border-line bg-white p-2 lg:flex-col">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="flex shrink-0 items-center gap-2 rounded-control px-3 py-2 text-sm font-medium text-navy-900 hover:bg-surface"
              >
                <link.icon className="size-4 text-muted" aria-hidden />
                {link.label}
                {"badge" in link && link.badge ? (
                  <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1 text-[11px] font-bold text-white">
                    {link.badge}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
