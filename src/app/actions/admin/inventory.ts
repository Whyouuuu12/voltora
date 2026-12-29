"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { DomainError, fieldErrorsFromZod, formString, toFailure } from "@/lib/action-utils";
import { writeAudit } from "@/lib/audit";
import { notifyRoles } from "@/lib/notifications";
import type { ActionResult } from "@/lib/types";

const MOVEMENT_TYPES = ["IN", "OUT", "ADJUSTMENT"] as const;

const adjustSchema = z.object({
  productId: z.string().uuid("Choose a product"),
  type: z.enum(MOVEMENT_TYPES),
  quantity: z.coerce.number().int("Use whole units").min(0, "Quantity cannot be negative").max(1_000_000),
  note: z.string().trim().min(3, "Add a short reason for this stock change").max(200),
  minStock: z.coerce.number().int().min(0).max(100_000).optional(),
});

export async function adjustStockAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.INVENTORY_MANAGE);
    const parsed = adjustSchema.safeParse({
      productId: formString(formData, "productId"),
      type: formString(formData, "type"),
      quantity: formString(formData, "quantity"),
      note: formString(formData, "note"),
      minStock: formString(formData, "minStock") || undefined,
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;
    if (input.type !== "ADJUSTMENT" && input.quantity <= 0) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { quantity: "Enter a quantity greater than zero." } };
    }

    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({ where: { id: input.productId, deletedAt: null }, select: { id: true, name: true } });
      if (!product) throw new DomainError("Product not found");

      // Lock the inventory row so concurrent orders or adjustments cannot interleave.
      const locked = await tx.$queryRaw<{ quantity: number; reserved: number; minStock: number }[]>`
        SELECT "quantity", "reserved", "minStock" FROM "inventory" WHERE "productId" = ${input.productId}::uuid FOR UPDATE
      `;
      const current = locked[0] ?? { quantity: 0, reserved: 0, minStock: 5 };
      if (locked.length === 0) {
        await tx.inventory.create({ data: { productId: input.productId, quantity: 0, reserved: 0, minStock: input.minStock ?? 5 } });
      }

      let nextQuantity: number;
      let delta: number;
      if (input.type === "IN") {
        nextQuantity = current.quantity + input.quantity;
        delta = input.quantity;
      } else if (input.type === "OUT") {
        if (input.quantity > current.quantity - current.reserved) {
          throw new DomainError(
            `Only ${Math.max(0, current.quantity - current.reserved)} unit(s) are available to remove (${current.reserved} reserved for open orders).`,
          );
        }
        nextQuantity = current.quantity - input.quantity;
        delta = -input.quantity;
      } else {
        if (input.quantity < current.reserved) {
          throw new DomainError(`Cannot set stock to ${input.quantity}: ${current.reserved} unit(s) are reserved for open orders.`);
        }
        nextQuantity = input.quantity;
        delta = input.quantity - current.quantity;
      }

      await tx.inventory.update({
        where: { productId: input.productId },
        data: { quantity: nextQuantity, ...(input.minStock != null ? { minStock: input.minStock } : {}) },
      });
      const movement = await tx.inventoryMovement.create({
        data: {
          productId: input.productId,
          type: input.type,
          quantity: delta,
          quantityAfter: nextQuantity,
          referenceType: "MANUAL",
          note: input.note,
          createdById: staff.id,
        },
      });
      const minStock = input.minStock ?? current.minStock;
      if (nextQuantity - current.reserved <= minStock && delta < 0) {
        await notifyRoles(
          ["SUPER_ADMIN", "ADMIN", "WAREHOUSE_STAFF"],
          {
            type: "INVENTORY",
            title: "Low stock alert",
            message: `${product.name} now has ${Math.max(0, nextQuantity - current.reserved)} available unit(s) (minimum ${minStock}).`,
            link: `/admin/inventory/${input.productId}`,
          },
          tx,
        );
      }
      return { productName: product.name, movementId: movement.id, nextQuantity, delta };
    });

    await writeAudit({
      actor: staff,
      action: "INVENTORY_ADJUSTED",
      entityType: "Inventory",
      entityId: input.productId,
      summary: `${input.type} ${result.delta >= 0 ? "+" : ""}${result.delta} for ${result.productName} (now ${result.nextQuantity})`,
      metadata: { type: input.type, quantity: result.delta, after: result.nextQuantity, note: input.note },
    });
    revalidatePath("/admin/inventory");
    revalidatePath(`/admin/inventory/${input.productId}`);
    revalidatePath("/products");
    return { ok: true, message: `Stock updated to ${result.nextQuantity} unit(s).` };
  } catch (error) {
    return toFailure(error);
  }
}
