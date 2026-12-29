"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { DomainError, fieldErrorsFromZod, formString, toFailure } from "@/lib/action-utils";
import { writeAudit } from "@/lib/audit";
import { notifyUser } from "@/lib/notifications";
import type { ActionResult } from "@/lib/types";

const statusSchema = z.object({
  userId: z.string().uuid(),
  status: z.enum(["ACTIVE", "SUSPENDED"]),
  reason: z.string().trim().max(200).optional(),
});

export async function setCustomerStatusAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.CUSTOMERS_MANAGE);
    const parsed = statusSchema.safeParse({
      userId: formString(formData, "userId"),
      status: formString(formData, "status"),
      reason: formString(formData, "reason") || undefined,
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;
    if (input.userId === staff.id) throw new DomainError("You cannot change your own account status.");

    const target = await prisma.user.findFirst({
      where: { id: input.userId },
      select: { id: true, email: true, name: true, status: true, roles: { select: { role: { select: { name: true } } } } },
    });
    if (!target) throw new DomainError("Customer not found");
    const roleNames = target.roles.map((r) => r.role.name);
    if (!roleNames.includes("CUSTOMER") || roleNames.some((r) => r !== "CUSTOMER")) {
      throw new DomainError("This account is not a customer account. Manage staff access from the Users page.");
    }
    if (target.status === input.status) return { ok: true, message: `Account is already ${input.status.toLowerCase()}.` };

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: target.id }, data: { status: input.status } });
      if (input.status === "SUSPENDED") {
        await tx.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: now } });
        await tx.adminSession.updateMany({ where: { userId: target.id, logoutAt: null }, data: { logoutAt: now } });
      }
      await notifyUser(tx, target.id, {
        type: "ACCOUNT",
        title: input.status === "SUSPENDED" ? "Account suspended" : "Account reactivated",
        message:
          input.status === "SUSPENDED"
            ? `Your account was suspended${input.reason ? `: ${input.reason}` : ""}. Contact support if you believe this is a mistake.`
            : "Your account was reactivated. You can sign in and place orders again.",
      });
    });
    await writeAudit({
      actor: staff,
      action: input.status === "SUSPENDED" ? "CUSTOMER_SUSPENDED" : "CUSTOMER_REACTIVATED",
      entityType: "User",
      entityId: target.id,
      summary: `${input.status === "SUSPENDED" ? "Suspended" : "Reactivated"} customer ${target.email}${input.reason ? `: ${input.reason}` : ""}`,
    });
    revalidatePath("/admin/customers");
    revalidatePath(`/admin/customers/${target.id}`);
    return { ok: true, message: input.status === "SUSPENDED" ? "Customer suspended and signed out of all sessions." : "Customer reactivated." };
  } catch (error) {
    return toFailure(error);
  }
}
