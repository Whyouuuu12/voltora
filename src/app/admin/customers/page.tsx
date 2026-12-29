import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { REVENUE_ORDER_STATUSES } from "@/lib/reporting";
import { buildQuery, formatDate, formatIDR, parsePage } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Customers" };

const PER_PAGE = 15;

export default async function AdminCustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage(PERMISSIONS.CUSTOMERS_VIEW);
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim() ?? "";
  const statusRaw = Array.isArray(sp.status) ? sp.status[0] : sp.status;
  const status = statusRaw === "ACTIVE" || statusRaw === "SUSPENDED" ? statusRaw : "";
  const page = parsePage(sp.page);

  const where = {
    deletedAt: null,
    roles: { some: { role: { name: "CUSTOMER" } } },
    ...(status ? { status: status as "ACTIVE" | "SUSPENDED" } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }, { phone: { contains: q, mode: "insensitive" as const } }] } : {}),
  };

  const [total, customers] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      select: { id: true, name: true, email: true, phone: true, status: true, createdAt: true, lastLoginAt: true, _count: { select: { orders: true } } },
    }),
  ]);
  const spendRows = customers.length
    ? await prisma.order.groupBy({
        by: ["userId"],
        where: { userId: { in: customers.map((c) => c.id) }, status: { in: [...REVENUE_ORDER_STATUSES] } },
        _sum: { grandTotal: true },
      })
    : [];
  const spendByUser = new Map(spendRows.map((row) => [row.userId, row._sum.grandTotal ?? 0]));
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div>
      <PageHeader title="Customers" description={`${total} customer account${total === 1 ? "" : "s"} match the current view.`} />

      <Card className="mb-5 p-4">
        <form method="get" action="/admin/customers" className="flex flex-wrap items-end gap-3">
          <div className="min-w-52 flex-1">
            <label htmlFor="q" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
              Search
            </label>
            <Input id="q" name="q" defaultValue={q} placeholder="Name, email or phone" className="h-9" />
          </div>
          <div>
            <label htmlFor="status" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
              Status
            </label>
            <Select id="status" name="status" defaultValue={status} className="h-9 w-36">
              <option value="">All</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </Select>
          </div>
          <Button type="submit" variant="secondary" size="sm" className="h-9">
            Apply
          </Button>
          {(q || status) && (
            <Button asChild variant="ghost" size="sm" className="h-9">
              <Link href="/admin/customers">Clear</Link>
            </Button>
          )}
        </form>
      </Card>

      {customers.length === 0 ? (
        <EmptyState
          icon={<Users className="size-8" aria-hidden />}
          title="No customers found"
          description={q || status ? "Try a different search or status filter." : "Customers appear here after they register an account."}
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <thead>
              <tr>
                <Th>Customer</Th>
                <Th>Phone</Th>
                <Th>Status</Th>
                <Th className="text-right">Orders</Th>
                <Th className="text-right">Lifetime spend</Th>
                <Th>Joined</Th>
                <Th>Last sign-in</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer.id} className="hover:bg-surface/60">
                  <Td>
                    <Link href={`/admin/customers/${customer.id}`} className="font-medium text-navy-900 hover:text-brand-600">
                      {customer.name}
                    </Link>
                    <p className="text-xs text-muted">{customer.email}</p>
                  </Td>
                  <Td className="whitespace-nowrap text-sm">{customer.phone ?? "—"}</Td>
                  <Td>
                    <Badge tone={customer.status === "ACTIVE" ? "success" : "danger"}>{customer.status === "ACTIVE" ? "Active" : "Suspended"}</Badge>
                  </Td>
                  <Td className="text-right">{customer._count.orders}</Td>
                  <Td className="whitespace-nowrap text-right font-semibold">{formatIDR(spendByUser.get(customer.id) ?? 0)}</Td>
                  <Td className="whitespace-nowrap text-xs text-muted">{formatDate(customer.createdAt)}</Td>
                  <Td className="whitespace-nowrap text-xs text-muted">{customer.lastLoginAt ? formatDate(customer.lastLoginAt) : "Never"}</Td>
                  <Td className="text-right">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/admin/customers/${customer.id}`}>View</Link>
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      <Pagination
        page={Math.min(page, totalPages)}
        totalPages={totalPages}
        buildHref={(p) => `/admin/customers${buildQuery({ q: q || undefined, status: status || undefined, page: p > 1 ? String(p) : undefined })}`}
        className="mt-6"
      />
    </div>
  );
}
