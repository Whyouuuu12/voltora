"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { DomainError, fieldErrorsFromZod, formString, toFailure } from "@/lib/action-utils";
import { writeAudit } from "@/lib/audit";
import { toDateOrNull } from "@/lib/utils";
import type { ActionResult } from "@/lib/types";

const couponSchema = z.object({
  id: z.string().uuid().optional(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,24}$/, "Use 3-24 letters, numbers, dashes or underscores"),
  description: z.string().trim().max(160).optional(),
  type: z.enum(["PERCENTAGE", "FIXED"]),
  value: z.coerce.number().int("Use whole numbers").min(1, "Value must be greater than zero").max(100_000_000),
  minPurchase: z.coerce.number().int().min(0).max(1_000_000_000),
  maxDiscount: z.coerce.number().int().min(0).max(100_000_000).optional(),
  startsAt: z.date().optional(),
  expiresAt: z.date().optional(),
  usageLimit: z.coerce.number().int().min(0).max(1_000_000).optional(),
  usageLimitPerUser: z.coerce.number().int().min(1, "At least one use per customer").max(100),
  isActive: z.boolean(),
});

export async function saveCouponAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.COUPONS_MANAGE);
    const idRaw = formString(formData, "id");
    const parsed = couponSchema.safeParse({
      id: idRaw || undefined,
      code: formString(formData, "code"),
      description: formString(formData, "description") || undefined,
      type: formString(formData, "type"),
      value: formString(formData, "value"),
      minPurchase: formString(formData, "minPurchase") || "0",
      maxDiscount: formString(formData, "maxDiscount") || undefined,
      startsAt: toDateOrNull(formString(formData, "startsAt") || null) ?? undefined,
      expiresAt: toDateOrNull(formString(formData, "expiresAt") || null) ?? undefined,
      usageLimit: formString(formData, "usageLimit") || undefined,
      usageLimitPerUser: formString(formData, "usageLimitPerUser") || "1",
      isActive: formString(formData, "isActive") === "on",
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;
    if (input.type === "PERCENTAGE" && input.value > 100) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { value: "A percentage discount cannot exceed 100." } };
    }
    if (input.type === "FIXED" && input.value < 1000) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { value: "A fixed discount must be at least Rp 1.000." } };
    }
    if (input.startsAt && input.expiresAt && input.expiresAt <= input.startsAt) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { expiresAt: "Expiry must be after the start date." } };
    }
    if (input.maxDiscount === 0) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { maxDiscount: "Leave empty for no cap, or enter an amount above zero." } };
    }
    if (input.usageLimit === 0) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { usageLimit: "Leave empty for unlimited uses, or enter a limit above zero." } };
    }
    const data = {
      code: input.code,
      description: input.description ?? null,
      type: input.type,
      value: input.value,
      minPurchase: input.minPurchase,
      maxDiscount: input.type === "PERCENTAGE" ? (input.maxDiscount ?? null) : null,
      startsAt: input.startsAt ?? null,
      expiresAt: input.expiresAt ?? null,
      usageLimit: input.usageLimit ?? null,
      usageLimitPerUser: input.usageLimitPerUser,
      isActive: input.isActive,
    };

    const clash = await prisma.coupon.findUnique({ where: { code: input.code }, select: { id: true } });
    if (clash && clash.id !== input.id) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { code: "Another coupon already uses this code." } };
    }

    if (input.id) {
      const existing = await prisma.coupon.findFirst({ where: { id: input.id, deletedAt: null }, select: { id: true } });
      if (!existing) throw new DomainError("Coupon not found");
      await prisma.coupon.update({ where: { id: input.id }, data });
      await writeAudit({ actor: staff, action: "COUPON_UPDATED", entityType: "Coupon", entityId: input.id, summary: `Updated coupon ${input.code}` });
    } else {
      const created = await prisma.coupon.create({ data });
      await writeAudit({ actor: staff, action: "COUPON_CREATED", entityType: "Coupon", entityId: created.id, summary: `Created coupon ${input.code}` });
    }
    revalidatePath("/admin/coupons");
    return { ok: true, message: "Coupon saved." };
  } catch (error) {
    return toFailure(error);
  }
}

export async function toggleCouponAction(couponId: string): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.COUPONS_MANAGE);
    const id = z.string().uuid().parse(couponId);
    const coupon = await prisma.coupon.findFirst({ where: { id, deletedAt: null }, select: { id: true, code: true, isActive: true } });
    if (!coupon) throw new DomainError("Coupon not found");
    await prisma.coupon.update({ where: { id }, data: { isActive: !coupon.isActive } });
    await writeAudit({
      actor: staff,
      action: coupon.isActive ? "COUPON_DEACTIVATED" : "COUPON_ACTIVATED",
      entityType: "Coupon",
      entityId: id,
      summary: `${coupon.isActive ? "Deactivated" : "Activated"} coupon ${coupon.code}`,
    });
    revalidatePath("/admin/coupons");
    return { ok: true, message: coupon.isActive ? "Coupon deactivated." : "Coupon activated." };
  } catch (error) {
    return toFailure(error);
  }
}
