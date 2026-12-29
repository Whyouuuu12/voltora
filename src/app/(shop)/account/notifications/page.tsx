import type { Metadata } from "next";
import Link from "next/link";
import { Bell, Package, ShieldCheck, Star, Truck } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/app/actions/account";
import { ActionButton } from "@/components/ui/action-button";
import { EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Notifications" };

const ICONS: Record<string, typeof Bell> = {
  ORDER: Package,
  PAYMENT: Bell,
  INVENTORY: Bell,
  SHIPMENT: Truck,
  ACCOUNT: ShieldCheck,
  REVIEW: Star,
  SYSTEM: Bell,
};

export default async function NotificationsPage() {
  const user = await requireUser("/account/notifications");
  const [notifications, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Notifications</h2>
          <p className="mt-1 text-sm text-muted">{unread > 0 ? `${unread} unread notification${unread === 1 ? "" : "s"}` : "You are all caught up."}</p>
        </div>
        {unread > 0 && (
          <ActionButton action={markAllNotificationsReadAction} variant="outline" size="sm">
            Mark all as read
          </ActionButton>
        )}
      </div>
      {notifications.length === 0 ? (
        <EmptyState icon={<Bell className="size-8" aria-hidden />} title="No notifications yet" description="Order, payment and delivery updates will appear here." />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-white">
          {notifications.map((item) => {
            const Icon = ICONS[item.type] ?? Bell;
            return (
              <li key={item.id} className={cn("flex items-start gap-3 px-5 py-4", !item.readAt && "bg-brand-50/60")}>
                <span className={cn("mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-control", item.readAt ? "bg-surface text-muted" : "bg-brand-100 text-brand-700")}>
                  <Icon className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-navy-900">
                    {item.title}
                    {!item.readAt && <span className="ml-2 align-middle text-[11px] font-semibold uppercase tracking-wide text-brand-600">New</span>}
                  </p>
                  <p className="mt-0.5 text-sm text-ink/90">{item.message}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted">
                    <span>{formatDateTime(item.createdAt)}</span>
                    {item.link && (
                      <Link href={item.link} className="font-medium text-brand-600 hover:underline">
                        Open
                      </Link>
                    )}
                  </div>
                </div>
                {!item.readAt && (
                  <ActionButton action={markNotificationReadAction.bind(null, item.id)} variant="ghost" size="sm">
                    Mark read
                  </ActionButton>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
