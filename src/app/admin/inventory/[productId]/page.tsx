import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Boxes } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { adjustStockAction } from "@/app/actions/admin/inventory";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, PageHeader, Table, Td, Th } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stock detail" };

const MOVEMENT_TONES: Record<string, "success" | "danger" | "info" | "warning" | "neutral" | "navy"> = {
  IN: "success",
  OUT: "danger",
  ADJUSTMENT: "info",
  RESERVATION: "warning",
  RELEASE: "neutral",
  SALE: "navy",
  RETURN: "success",
};

const MOVEMENT_LABELS: Record<string, string> = {
  IN: "Stock in",
  OUT: "Stock out",
  ADJUSTMENT: "Adjustment",
  RESERVATION: "Reservation",
  RELEASE: "Release",
  SALE: "Sale",
  RETURN: "Return / restock",
};

export default async function AdminInventoryDetailPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  const user = await requireStaffPage(PERMISSIONS.INVENTORY_VIEW);
  const canManage = hasPermission(user.permissions, PERMISSIONS.INVENTORY_MANAGE);

  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      name: true,
      sku: true,
      status: true,
      deletedAt: true,
      inventory: true,
      images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], take: 1 },
      movements: { orderBy: { createdAt: "desc" }, take: 60, include: { createdBy: { select: { name: true, email: true } } } },
    },
  });
  if (!product) notFound();

  const quantity = product.inventory?.quantity ?? 0;
  const reserved = product.inventory?.reserved ?? 0;
  const minStock = product.inventory?.minStock ?? 5;
  const available = quantity - reserved;

  return (
    <div>
      <Link href="/admin/inventory" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Back to inventory
      </Link>
      <PageHeader
        title={product.name}
        description={`SKU ${product.sku}${product.deletedAt ? " · archived product" : ""}`}
        actions={
          <Link href={`/admin/products/${product.id}`} className="text-sm font-medium text-brand-600 hover:underline">
            Open product
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">On hand</p>
            <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{quantity}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Reserved for orders</p>
            <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{reserved}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Available to sell</p>
            <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{Math.max(0, available)}</p>
            <div className="mt-1">
              {available <= 0 ? <Badge tone="danger">Out of stock</Badge> : available <= minStock ? <Badge tone="warning">Low stock</Badge> : <Badge tone="success">In stock</Badge>}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Low stock threshold</p>
            <p className="mt-2 font-heading text-2xl font-extrabold text-navy-900">{minStock}</p>
          </CardContent>
        </Card>
      </div>

      {canManage && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Boxes className="size-4 text-brand-500" aria-hidden /> Record stock movement
            </CardTitle>
          </CardHeader>
          <CardContent>
            {product.deletedAt ? (
              <p className="text-sm text-muted">This product is archived. Restore it before adjusting stock.</p>
            ) : (
              <ActionForm action={adjustStockAction} submitLabel="Save stock movement" pendingText="Saving..." successText="Stock movement recorded." className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-start" resetOnSuccess>
                <input type="hidden" name="productId" value={product.id} />
                <Field label="Movement type" htmlFor="adjust-type">
                  <Select id="adjust-type" name="type" defaultValue="IN" required>
                    <option value="IN">Stock in (add units)</option>
                    <option value="OUT">Stock out (remove units)</option>
                    <option value="ADJUSTMENT">Set exact quantity</option>
                  </Select>
                </Field>
                <Field label="Quantity" htmlFor="adjust-quantity" hint="For “Set exact quantity”, enter the new total on hand.">
                  <Input id="adjust-quantity" name="quantity" type="number" min={0} required placeholder="0" />
                </Field>
                <Field label="Low stock threshold (optional)" htmlFor="adjust-minstock">
                  <Input id="adjust-minstock" name="minStock" type="number" min={0} defaultValue={minStock} />
                </Field>
                <Field label="Reason" htmlFor="adjust-note">
                  <Textarea id="adjust-note" name="note" required minLength={3} maxLength={200} rows={2} placeholder="Restock from supplier, damaged in warehouse, stock count correction..." />
                </Field>
              </ActionForm>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="mt-6 overflow-hidden">
        <CardHeader>
          <CardTitle>Movement history</CardTitle>
          <span className="text-xs text-muted">Latest {product.movements.length} movements</span>
        </CardHeader>
        {product.movements.length === 0 ? (
          <CardContent>
            <p className="text-sm text-muted">No stock movements recorded for this product yet.</p>
          </CardContent>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Type</Th>
                <Th className="text-right">Change</Th>
                <Th className="text-right">On hand after</Th>
                <Th>Note</Th>
                <Th>By</Th>
              </tr>
            </thead>
            <tbody>
              {product.movements.map((movement) => (
                <tr key={movement.id}>
                  <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(movement.createdAt)}</Td>
                  <Td>
                    <Badge tone={MOVEMENT_TONES[movement.type] ?? "neutral"}>{MOVEMENT_LABELS[movement.type] ?? movement.type}</Badge>
                  </Td>
                  <Td className="text-right font-mono text-xs font-semibold">
                    {movement.quantity > 0 ? `+${movement.quantity}` : movement.quantity}
                  </Td>
                  <Td className="text-right font-semibold">{movement.quantityAfter}</Td>
                  <Td className="max-w-xs text-xs text-muted">
                    {movement.note ?? "—"}
                    {movement.referenceType && movement.referenceId ? (
                      <span className="block text-[11px] text-muted/80">
                        {movement.referenceType === "ORDER" ? (
                          <Link href={`/admin/orders/${movement.referenceId}`} className="text-brand-600 hover:underline">
                            View order
                          </Link>
                        ) : (
                          `${movement.referenceType} ${movement.referenceId}`
                        )}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="text-xs text-muted">{movement.createdBy?.name ?? "System"}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
