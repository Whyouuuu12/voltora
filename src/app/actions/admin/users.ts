"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { DomainError, fieldErrorsFromZod, formString, toFailure } from "@/lib/action-utils";
import { writeAudit } from "@/lib/audit";
import { hashPassword, passwordProblem } from "@/lib/password";
import { notifyUser } from "@/lib/notifications";
import { STAFF_ROLES } from "@/lib/types";
import type { ActionResult } from "@/lib/types";

const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address").max(160);

const createStaffSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(80),
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(200),
  role: z.enum(STAFF_ROLES),
});

export async function createStaffAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.USERS_MANAGE);
    const parsed = createStaffSchema.safeParse({
      name: formString(formData, "name"),
      email: formString(formData, "email"),
      password: formString(formData, "password"),
      role: formString(formData, "role"),
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;
    const problem = passwordProblem(input.password);
    if (problem) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { password: problem } };

    const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (existing) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: { email: "An account already uses this email." } };
    const role = await prisma.role.findUnique({ where: { name: input.role }, select: { id: true } });
    if (!role) throw new DomainError("That role is not configured in the database. Run the seed to restore system roles.");

    const passwordHash = await hashPassword(input.password);
    const created = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        roles: { create: { roleId: role.id } },
      },
      select: { id: true, email: true },
    });
    await writeAudit({
      actor: staff,
      action: "STAFF_CREATED",
      entityType: "User",
      entityId: created.id,
      summary: `Created staff account ${created.email} with role ${input.role}`,
    });
    revalidatePath("/admin/users");
    return { ok: true, message: `Staff account created. ${input.name} must set up two-factor authentication at first sign-in before opening the admin area.` };
  } catch (error) {
    return toFailure(error);
  }
}

const updateRoleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(STAFF_ROLES),
});

export async function updateStaffRoleAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.USERS_MANAGE);
    const parsed = updateRoleSchema.safeParse({ userId: formString(formData, "userId"), role: formString(formData, "role") });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;
    if (input.userId === staff.id) throw new DomainError("You cannot change your own role.");

    const target = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { id: true, email: true, roles: { select: { role: { select: { id: true, name: true } } } } },
    });
    if (!target) throw new DomainError("User not found");
    const names = target.roles.map((r) => r.role.name);
    if (!names.some((n) => (STAFF_ROLES as readonly string[]).includes(n))) throw new DomainError("Customer accounts cannot be assigned staff roles");
    if (names.includes("SUPER_ADMIN")) throw new DomainError("The super admin role cannot be changed here.");
    if (names.length === 1 && names[0] === input.role) return { ok: true, message: "Role is unchanged." };

    const role = await prisma.role.findUnique({ where: { name: input.role }, select: { id: true } });
    if (!role) throw new DomainError("That role is not configured in the database.");

    await prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: target.id } });
      await tx.userRole.create({ data: { userId: target.id, roleId: role.id } });
      // Permissions changed: force a fresh sign-in so stale permission caches never linger.
      await tx.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.adminSession.updateMany({ where: { userId: target.id, logoutAt: null }, data: { logoutAt: new Date() } });
      await notifyUser(tx, target.id, {
        type: "ACCOUNT",
        title: "Staff role updated",
        message: `Your staff role was changed to ${input.role.replace(/_/g, " ").toLowerCase()}. Sign in again to continue.`,
      });
    });
    await writeAudit({
      actor: staff,
      action: "STAFF_ROLE_CHANGED",
      entityType: "User",
      entityId: target.id,
      summary: `Role for ${target.email} changed from ${names.join(", ")} to ${input.role}`,
    });
    revalidatePath("/admin/users");
    return { ok: true, message: "Role updated. The staff member was signed out and must sign in again." };
  } catch (error) {
    return toFailure(error);
  }
}

const staffStatusSchema = z.object({
  userId: z.string().uuid(),
  status: z.enum(["ACTIVE", "SUSPENDED"]),
});

export async function setStaffStatusAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.USERS_MANAGE);
    const parsed = staffStatusSchema.safeParse({ userId: formString(formData, "userId"), status: formString(formData, "status") });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;
    if (input.userId === staff.id) throw new DomainError("You cannot suspend your own account.");

    const target = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { id: true, email: true, status: true, roles: { select: { role: { select: { name: true } } } } },
    });
    if (!target) throw new DomainError("User not found");
    const names = target.roles.map((r) => r.role.name);
    if (!names.some((n) => (STAFF_ROLES as readonly string[]).includes(n))) throw new DomainError("Not a staff account");
    if (names.includes("SUPER_ADMIN") && input.status === "SUSPENDED") throw new DomainError("The super admin account cannot be suspended.");
    if (target.status === input.status) return { ok: true, message: "Status is unchanged." };
    if (target.status === "SUSPENDED" && input.status === "ACTIVE" && names.includes("SUPER_ADMIN"))
      throw new DomainError("The super admin account cannot be modified from this page.");

    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: target.id }, data: { status: input.status } });
      if (input.status === "SUSPENDED") {
        await tx.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.adminSession.updateMany({ where: { userId: target.id, logoutAt: null }, data: { logoutAt: new Date() } });
      }
    });
    await writeAudit({
      actor: staff,
      action: input.status === "SUSPENDED" ? "STAFF_SUSPENDED" : "STAFF_REACTIVATED",
      entityType: "User",
      entityId: target.id,
      summary: `${input.status === "SUSPENDED" ? "Suspended" : "Reactivated"} staff account ${target.email}`,
    });
    revalidatePath("/admin/users");
    return { ok: true, message: input.status === "SUSPENDED" ? "Staff account suspended and signed out." : "Staff account reactivated." };
  } catch (error) {
    return toFailure(error);
  }
}
