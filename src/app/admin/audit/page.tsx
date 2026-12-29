import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { History, Search } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { formatDateTime, buildQuery } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Audit log" };

const PER_PAGE = 30;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function actionTone(action: string) {
  if (/(DELETE|REMOVED|SUSPEND|CANCEL|REFUND|REJECT|ARCHIVE|FAILED|EXPIRED)/.test(action)) return "danger" as const;
  if (/(CREATE|ADDED|PAID|APPROVED|RESTORE)/.test(action)) return "success" as const;
  if (/(UPDATE|CHANGED|SHIPPED|ADJUST|MODERAT|EXPORTED)/.test(action)) return "info" as const;
  return "neutral" as const;
}

function entityHref(entityType: string, entityId: string | null): string | null {
  if (!entityId || !UUID_RE.test(entityId)) return null;
  if (entityType === "Order") return `/admin/orders/${entityId}`;
  if (entityType === "Product") return `/admin/products/${entityId}`;
  if (entityType === "User") return `/admin/customers/${entityId}`;
  return null;
}

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage(PERMISSIONS.AUDIT_VIEW);
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 80);
  const entity = (typeof sp.entity === "string" ? sp.entity : "").trim().slice(0, 40);
  const rawPage = Number(typeof sp.page === "string" ? sp.page : "1");
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const where = {
    ...(entity ? { entityType: entity } : {}),
    ...(q
      ? {
          OR: [
            { action: { contains: q.toUpperCase(), mode: "insensitive" as const } },
            { summary: { contains: q, mode: "insensitive" as const } },
            { actorEmail: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [total, logs, entityTypes] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER_PAGE, take: PER_PAGE }),
    prisma.auditLog.groupBy({ by: ["entityType"], _count: { _all: true, entityType: true }, orderBy: { _count: { entityType: "desc" } } }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  if (page > totalPages && total > 0) redirect(`/admin/audit${buildQuery({ q: q || undefined, entity: entity || undefined, page: String(totalPages) })}`);

  return (
    <div>
      <PageHeader
        title="Audit log"
        description="Every privileged action is recorded with who did it, when, and on what. Newest first."
        actions={
          <span className="inline-flex items-center gap-1.5 text-sm text-muted">
            <History className="size-4" aria-hidden /> {total} {total === 1 ? "entry" : "entries"}
          </span>
        }
      />

      <Card>
        <CardContent className="p-0">
          <form method="get" action="/admin/audit" className="flex flex-wrap items-end gap-3 border-b border-line p-4">
            <div className="min-w-56 flex-1">
              <label htmlFor="audit-q" className="mb-1 block text-xs font-medium text-muted">
                Search action, summary or actor email
              </label>
              <Input id="audit-q" name="q" defaultValue={q} placeholder="e.g. REFUNDED, order INV-2026, admin@..." />
            </div>
            <div>
              <label htmlFor="audit-entity" className="mb-1 block text-xs font-medium text-muted">
                Entity
              </label>
              <select
                id="audit-entity"
                name="entity"
                defaultValue={entity}
                className="h-10 rounded-control border border-line bg-white px-3 text-sm text-navy-900"
              >
                <option value="">All entities</option>
                {entityTypes.map((row) => (
                  <option key={row.entityType} value={row.entityType}>
                    {row.entityType} ({row._count._all})
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" variant="outline">
              <Search className="size-4" aria-hidden /> Filter
            </Button>
            {(q || entity) && (
              <Link href="/admin/audit" className="inline-flex h-10 items-center px-2 text-sm font-medium text-brand-600 hover:underline">
                Clear
              </Link>
            )}
          </form>

          {logs.length === 0 ? (
            <div className="p-6">
              <EmptyState title="No audit entries found" description={q || entity ? "Try a different search term or clear the filters." : "Privileged actions will appear here as staff work in the admin area."} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <thead>
                  <tr>
                    <Th>Time (WIB)</Th>
                    <Th>Actor</Th>
                    <Th>Action</Th>
                    <Th>Entity</Th>
                    <Th>Summary</Th>
                    <Th>IP</Th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => {
                    const href = entityHref(log.entityType, log.entityId);
                    return (
                      <tr key={log.id}>
                        <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(log.createdAt)}</Td>
                        <Td className="whitespace-nowrap text-xs">{log.actorEmail ?? <span className="text-muted">System</span>}</Td>
                        <Td>
                          <Badge tone={actionTone(log.action)} className="font-mono">
                            {log.action}
                          </Badge>
                        </Td>
                        <Td className="whitespace-nowrap text-xs">
                          <span className="font-medium text-navy-900">{log.entityType}</span>
                          {log.entityId ? (
                            href ? (
                              <Link href={href} className="ml-1 font-mono text-brand-600 hover:underline">
                                {log.entityId.slice(0, 8)}
                              </Link>
                            ) : (
                              <span className="ml-1 font-mono text-muted">{log.entityId.slice(0, 8)}</span>
                            )
                          ) : null}
                        </Td>
                        <Td className="max-w-96 text-sm">{log.summary ?? <span className="text-muted">â€”</span>}</Td>
                        <Td className="whitespace-nowrap font-mono text-xs text-muted">{log.ipAddress ?? "â€”"}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          )}
          <div className="border-t border-line p-4">
            <Pagination
              page={page}
              totalPages={totalPages}
              buildHref={(target) => `/admin/audit${buildQuery({ q: q || undefined, entity: entity || undefined, page: target > 1 ? String(target) : undefined })}`}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
