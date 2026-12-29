import type { Metadata } from "next";
import Link from "next/link";
import { Prisma } from "@prisma/client";
import { Warehouse } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { buildQuery, parsePage } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Inventory" };

const PER_PAGE = 15;

interface Row {
  id: string;
  name: string;
  sku: string;
  status: string;
  quantity: number;
  reserved: number;
  minStock: number;
  updatedAt: Date | null;
  image: string | null;
}

export default async function AdminInventoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage(PERMISSIONS.INVENTORY_VIEW);
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim() ?? "";
  const lowOnly = sp.low === "1";
  const page = parsePage(sp.page);
  const like = `%${q}%`;
  const offset = (page - 1) * PER_PAGE;

  const [rows, countRows] = await Promise.all([
    prisma.$queryRaw<Row[]>`
      SELECT p."id", p."name", p."sku", p."status"::text AS status,
             COALESCE(i."quantity", 0)::int AS quantity,
             COALESCE(i."reserved", 0)::int AS reserved,
             COALESCE(i."minStock", 5)::int AS "minStock",
             i."updatedAt",
             (SELECT pi."url" FROM "product_images" pi WHERE pi."productId" = p."id" ORDER BY pi."sortOrder" ASC, pi."createdAt" ASC LIMIT 1) AS image
      FROM "products" p LEFT JOIN "inventory" i ON i."productId" = p."id"
      WHERE p."deletedAt" IS NULL
        AND (${q}::text = '' OR p."name" ILIKE ${like}::text OR p."sku" ILIKE ${like}::text)
        AND (${lowOnly}::boolean = false OR (COALESCE(i."quantity", 0) - COALESCE(i."reserved", 0)) <= COALESCE(i."minStock", 5))
      ORDER BY ((COALESCE(i."quantity", 0) - COALESCE(i."reserved", 0)) <= COALESCE(i."minStock", 5)) DESC, p."name" ASC
      LIMIT ${PER_PAGE} OFFSET ${offset}
    `,
    prisma.$queryRaw<{ count: number }[]>`
      SELECT COUNT(*)::int AS count
      FROM "products" p LEFT JOIN "inventory" i ON i."productId" = p."id"
      WHERE p."deletedAt" IS NULL
        AND (${q}::text = '' OR p."name" ILIKE ${like}::text OR p."sku" ILIKE ${like}::text)
        AND (${lowOnly}::boolean = false OR (COALESCE(i."quantity", 0) - COALESCE(i."reserved", 0)) <= COALESCE(i."minStock", 5))
    `,
  ]);
  const total = countRows[0]?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div>
      <PageHeader title="Inventory" description="On-hand stock, reservations held for open orders, and low-stock alerts." />

      <Card className="mb-5 p-4">
        <form method="get" action="/admin/inventory" className="flex flex-wrap items-end gap-3">
          <div className="min-w-52 flex-1">
            <label htmlFor="q" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
              Search
            </label>
            <Input id="q" name="q" defaultValue={q} placeholder="Product name or SKU" className="h-9" />
          </div>
          <label className="flex h-9 items-center gap-2 text-sm font-medium text-navy-900">
            <input type="checkbox" name="low" value="1" defaultChecked={lowOnly} className="size-4 accent-brand-500" /> Low stock only
          </label>
          <Button type="submit" variant="secondary" size="sm" className="h-9">
            Apply
          </Button>
          {(q || lowOnly) && (
            <Button asChild variant="ghost" size="sm" className="h-9">
              <Link href="/admin/inventory">Clear</Link>
            </Button>
          )}
        </form>
      </Card>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Warehouse className="size-8" aria-hidden />}
          title={q || lowOnly ? "No stock records match this view" : "No products to track yet"}
          description={q || lowOnly ? "Try a different search or turn off the low-stock filter." : "Products you create will appear here with their stock levels."}
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th className="text-right">On hand</Th>
                <Th className="text-right">Reserved</Th>
                <Th className="text-right">Available</Th>
                <Th className="text-right">Min</Th>
                <Th>Level</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const available = row.quantity - row.reserved;
                const low = available <= row.minStock;
                return (
                  <tr key={row.id} className="hover:bg-surface/60">
                    <Td>
                      <div className="flex items-center gap-3">
                        {row.image ? (
                          <img src={row.image} alt="" width={40} height={40} className="size-10 shrink-0 rounded-control border border-line bg-brand-50 object-cover" />
                        ) : (
                          <span className="size-10 shrink-0 rounded-control border border-dashed border-line bg-surface" />
                        )}
                        <div className="min-w-0">
                          <Link href={`/admin/inventory/${row.id}`} className="font-medium text-navy-900 hover:text-brand-600">
                            {row.name}
                          </Link>
                          <p className="font-mono text-xs text-muted">
                            {row.sku}
                            {row.status !== "ACTIVE" ? ` Â· ${row.status.toLowerCase()}` : ""}
                          </p>
                        </div>
                      </div>
                    </Td>
                    <Td className="text-right font-semibold">{row.quantity}</Td>
                    <Td className="text-right text-muted">{row.reserved}</Td>
                    <Td className="text-right font-semibold text-navy-900">{Math.max(0, available)}</Td>
                    <Td className="text-right text-muted">{row.minStock}</Td>
                    <Td>
                      {available <= 0 ? (
                        <Badge tone="danger">Out of stock</Badge>
                      ) : low ? (
                        <Badge tone="warning">Low stock</Badge>
                      ) : (
                        <Badge tone="success">In stock</Badge>
                      )}
                    </Td>
                    <Td className="text-right">
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/admin/inventory/${row.id}`}>Manage</Link>
                      </Button>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}

      <Pagination
        page={Math.min(page, totalPages)}
        totalPages={totalPages}
        buildHref={(p) => `/admin/inventory${buildQuery({ q: q || undefined, low: lowOnly ? "1" : undefined, page: p > 1 ? String(p) : undefined })}`}
        className="mt-6"
      />
      <p className="mt-3 text-xs text-muted">
        Available = on hand âˆ’ reserved. Reserved units are held for orders awaiting payment or fulfilment and cannot be removed by stock-out adjustments.
      </p>
    </div>
  );
}
