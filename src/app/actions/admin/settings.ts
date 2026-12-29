"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { DomainError, fieldErrorsFromZod, formString, toFailure } from "@/lib/action-utils";
import { writeAudit } from "@/lib/audit";
import { updateSetting } from "@/lib/settings";
import { isAllowedImageUrl } from "@/lib/storage";
import type { ActionResult } from "@/lib/types";

const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address").max(160);

const storeSchema = z.object({
  name: z.string().trim().min(2, "Store name is required").max(80),
  tagline: z.string().trim().max(160),
  email: emailSchema,
  phone: z.string().trim().min(5, "Phone number is required").max(40),
  address: z.string().trim().min(5, "Address is required").max(300),
  logoUrl: z.string().trim().max(500).optional(),
});

const taxSchema = z.object({
  enabled: z.boolean(),
  ratePercent: z.coerce.number().min(0, "Cannot be negative").max(50, "Tax rate above 50% is almost certainly a mistake"),
  label: z.string().trim().min(2, "Label is required").max(20),
});

const paymentSchema = z.object({
  expiryMinutes: z.coerce.number().int().min(5, "At least 5 minutes").max(1440, "At most 24 hours"),
  instructions: z.string().trim().min(10, "Add payment instructions for customers").max(1000),
});

const notificationsSchema = z.object({
  emailEnabled: z.boolean(),
});

export async function saveSettingsAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.SETTINGS_MANAGE);
    const section = formString(formData, "section");

    if (section === "store") {
      const parsed = storeSchema.safeParse({
        name: formString(formData, "name"),
        tagline: formString(formData, "tagline"),
        email: formString(formData, "email"),
        phone: formString(formData, "phone"),
        address: formString(formData, "address"),
        logoUrl: formString(formData, "logoUrl") || undefined,
      });
      if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
      if (parsed.data.logoUrl && !isAllowedImageUrl(parsed.data.logoUrl)) {
        return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { logoUrl: "Use an uploaded image or an https URL from an approved host." } };
      }
      await updateSetting("store", { ...parsed.data, logoUrl: parsed.data.logoUrl ?? "" }, staff.id);
      await writeAudit({ actor: staff, action: "SETTINGS_UPDATED", entityType: "Setting", entityId: "store", summary: "Updated store profile settings" });
    } else if (section === "tax") {
      const parsed = taxSchema.safeParse({
        enabled: formString(formData, "enabled") === "on",
        ratePercent: formString(formData, "ratePercent") || "0",
        label: formString(formData, "label"),
      });
      if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
      await updateSetting("tax", parsed.data, staff.id);
      await writeAudit({ actor: staff, action: "SETTINGS_UPDATED", entityType: "Setting", entityId: "tax", summary: `Updated tax settings (${parsed.data.enabled ? `${parsed.data.ratePercent}% ${parsed.data.label}` : "disabled"})` });
    } else if (section === "payment") {
      const parsed = paymentSchema.safeParse({
        expiryMinutes: formString(formData, "expiryMinutes"),
        instructions: formString(formData, "instructions"),
      });
      if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
      await updateSetting("payment", parsed.data, staff.id);
      await writeAudit({ actor: staff, action: "SETTINGS_UPDATED", entityType: "Setting", entityId: "payment", summary: `Updated payment settings (expiry ${parsed.data.expiryMinutes} minutes)` });
    } else if (section === "notifications") {
      const parsed = notificationsSchema.safeParse({ emailEnabled: formString(formData, "emailEnabled") === "on" });
      if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
      await updateSetting("notifications", parsed.data, staff.id);
      await writeAudit({ actor: staff, action: "SETTINGS_UPDATED", entityType: "Setting", entityId: "notifications", summary: `Email notifications ${parsed.data.emailEnabled ? "enabled" : "disabled"}` });
    } else {
      throw new DomainError("Unknown settings section");
    }
    revalidatePath("/admin/settings");
    revalidatePath("/");
    return { ok: true, message: "Settings saved." };
  } catch (error) {
    return toFailure(error);
  }
}

const shippingSchema = z.object({
  id: z.string().uuid().optional(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,20}$/, "Use 2-20 uppercase letters, numbers, dashes or underscores"),
  name: z.string().trim().min(2, "Name is required").max(60),
  description: z.string().trim().max(160).optional(),
  cost: z.coerce.number().int().min(0).max(10_000_000),
  etaMinDays: z.coerce.number().int().min(0).max(60),
  etaMaxDays: z.coerce.number().int().min(0).max(90),
  sortOrder: z.coerce.number().int().min(0).max(999),
  isActive: z.boolean(),
});

export async function saveShippingMethodAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.SETTINGS_MANAGE);
    const idRaw = formString(formData, "id");
    const parsed = shippingSchema.safeParse({
      id: idRaw || undefined,
      code: formString(formData, "code"),
      name: formString(formData, "name"),
      description: formString(formData, "description") || undefined,
      cost: formString(formData, "cost"),
      etaMinDays: formString(formData, "etaMinDays"),
      etaMaxDays: formString(formData, "etaMaxDays"),
      sortOrder: formString(formData, "sortOrder") || "0",
      isActive: formString(formData, "isActive") === "on",
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;
    if (input.etaMaxDays < input.etaMinDays) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { etaMaxDays: "Maximum days must be at least the minimum." } };
    }
    const clash = await prisma.shippingMethod.findUnique({ where: { code: input.code }, select: { id: true } });
    if (clash && clash.id !== input.id) {
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { code: "Another shipping method uses this code." } };
    }
    const data = {
      code: input.code,
      name: input.name,
      description: input.description ?? null,
      cost: input.cost,
      etaMinDays: input.etaMinDays,
      etaMaxDays: input.etaMaxDays,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
    };
    if (input.id) {
      const existing = await prisma.shippingMethod.findUnique({ where: { id: input.id }, select: { id: true } });
      if (!existing) throw new DomainError("Shipping method not found");
      await prisma.shippingMethod.update({ where: { id: input.id }, data });
      await writeAudit({ actor: staff, action: "SHIPPING_METHOD_UPDATED", entityType: "ShippingMethod", entityId: input.id, summary: `Updated shipping method ${input.code}` });
    } else {
      const created = await prisma.shippingMethod.create({ data });
      await writeAudit({ actor: staff, action: "SHIPPING_METHOD_CREATED", entityType: "ShippingMethod", entityId: created.id, summary: `Created shipping method ${input.code}` });
    }
    revalidatePath("/admin/settings");
    revalidatePath("/checkout");
    return { ok: true, message: "Shipping method saved." };
  } catch (error) {
    return toFailure(error);
  }
}
