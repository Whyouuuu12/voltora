"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  clearPendingTwoFactor,
  createSession,
  destroyCurrentSession,
  markSessionVerified,
  readPendingTwoFactor,
  revokeOtherSessions,
  setPendingTwoFactor,
  getSessionUser,
} from "@/lib/auth";
import { hashPassword, passwordProblem, verifyPassword, PASSWORD_MIN_LENGTH } from "@/lib/password";
import { decryptSecret, encryptSecret, randomToken, sanitizeRedirect, sha256Hex, siteUrl } from "@/lib/crypto";
import { getRequestMeta } from "@/lib/security";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { generateTotpSecret, verifyTotp } from "@/lib/totp";
import { mergeGuestCart } from "@/lib/cart";
import { sendEmail } from "@/lib/email";
import { writeAudit } from "@/lib/audit";
import { formString, toFailure, DomainError } from "@/lib/action-utils";
import type { ActionResult } from "@/lib/types";

const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address");

const registerSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
    email: emailSchema,
    phone: z.string().trim().regex(/^[+0-9][0-9\s-]{7,18}$/, "Enter a valid phone number"),
    password: z.string().min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`).max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] });

export async function registerAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const meta = await getRequestMeta();
  const next = sanitizeRedirect(formString(formData, "next"), "/account");
  try {
    const limited = rateLimit(`register:${meta.ip ?? "unknown"}`, RATE_LIMITS.REGISTER.limit, RATE_LIMITS.REGISTER.windowMs);
    if (!limited.success) throw new DomainError("Too many sign-up attempts. Please try again later.");
    const data = registerSchema.parse({
      name: formString(formData, "name"),
      email: formString(formData, "email"),
      phone: formString(formData, "phone"),
      password: formString(formData, "password"),
      confirmPassword: formString(formData, "confirmPassword"),
    });
    const problem = passwordProblem(data.password);
    if (problem) throw new DomainError(problem);
    const existing = await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } });
    if (existing) throw new DomainError("An account with this email already exists. Try signing in instead.");

    const customerRole = await prisma.role.findUnique({ where: { name: "CUSTOMER" }, select: { id: true } });
    if (!customerRole) throw new DomainError("Customer registration is not available right now.");
    const passwordHash = await hashPassword(data.password);
    const user = await prisma.user.create({
      data: {
        email: data.email,
        name: data.name,
        phone: data.phone,
        passwordHash,
        roles: { create: { roleId: customerRole.id } },
        profile: { create: { fullName: data.name } },
      },
      select: { id: true, email: true },
    });
    await createSession(user.id, { twoFactorVerified: true, isStaff: false });
    await mergeGuestCart(user.id);
    await writeAudit({ actor: user, action: "ACCOUNT_REGISTERED", entityType: "User", entityId: user.id, summary: `Customer account created (${user.email})` });
  } catch (error) {
    return toFailure(error);
  }
  redirect(next);
}

export async function loginAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const meta = await getRequestMeta();
  const nextRaw = formString(formData, "next");
  let destination: string;
  try {
    const email = emailSchema.parse(formString(formData, "email"));
    const password = formString(formData, "password");
    if (!password) throw new DomainError("Enter your password");

    const ipLimit = rateLimit(`login-ip:${meta.ip ?? "unknown"}`, RATE_LIMITS.LOGIN_IP.limit, RATE_LIMITS.LOGIN_IP.windowMs);
    const emailLimit = rateLimit(`login-email:${email}`, RATE_LIMITS.LOGIN_EMAIL.limit, RATE_LIMITS.LOGIN_EMAIL.windowMs);
    if (!ipLimit.success || !emailLimit.success) {
      throw new DomainError("Too many sign-in attempts. Please wait a few minutes and try again.");
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: { roles: { include: { role: { select: { name: true } } } } },
    });
    const genericError = "Incorrect email or password";
    if (!user || user.deletedAt) throw new DomainError(genericError);
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new DomainError("This account is temporarily locked after repeated failed attempts. Try again later or reset your password.");
    }
    if (user.status !== "ACTIVE") throw new DomainError("This account has been suspended. Please contact support.");

    const ok = await verifyPassword(user.passwordHash, password);
    if (!ok) {
      const failed = user.failedLoginAttempts + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: failed,
          lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null,
        },
      });
      await writeAudit({ actor: { id: user.id, email: user.email }, action: "LOGIN_FAILED", entityType: "User", entityId: user.id, summary: "Wrong password" });
      throw new DomainError(genericError);
    }

    const roleNames = user.roles.map((r) => r.role.name);
    const isStaff = roleNames.some((r) => ["SUPER_ADMIN", "ADMIN", "WAREHOUSE_STAFF", "CUSTOMER_SERVICE"].includes(r));
    const safeNext = sanitizeRedirect(nextRaw, isStaff ? "/admin" : "/account");

    if (isStaff && user.totpEnabled && user.totpSecret) {
      await setPendingTwoFactor(user.id);
      destination = `/login/2fa?next=${encodeURIComponent(safeNext)}`;
    } else {
      await prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } });
      await createSession(user.id, { twoFactorVerified: !isStaff, isStaff });
      if (!isStaff) await mergeGuestCart(user.id);
      await writeAudit({ actor: { id: user.id, email: user.email }, action: isStaff ? "STAFF_LOGIN" : "CUSTOMER_LOGIN", entityType: "User", entityId: user.id, summary: `${roleNames.join(", ")} signed in` });
      destination = isStaff && !user.totpEnabled ? "/account/security?setup2fa=1" : safeNext;
    }
  } catch (error) {
    return toFailure(error);
  }
  redirect(destination);
}

export async function verifyTwoFactorAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const meta = await getRequestMeta();
  const nextRaw = formString(formData, "next");
  let destination = "/admin";
  try {
    const pendingUserId = await readPendingTwoFactor();
    if (!pendingUserId) throw new DomainError("Your verification session expired. Please sign in again.");
    const limit = rateLimit(`2fa:${pendingUserId}:${meta.ip ?? "unknown"}`, RATE_LIMITS.TWO_FACTOR.limit, RATE_LIMITS.TWO_FACTOR.windowMs);
    if (!limit.success) throw new DomainError("Too many verification attempts. Please wait a few minutes.");

    const code = formString(formData, "code").replace(/\s+/g, "");
    if (!/^\d{6}$/.test(code)) throw new DomainError("Enter the 6-digit code from your authenticator app");

    const user = await prisma.user.findUnique({ where: { id: pendingUserId }, include: { roles: { include: { role: { select: { name: true } } } } } });
    if (!user || !user.totpEnabled || !user.totpSecret || user.deletedAt || user.status !== "ACTIVE") {
      await clearPendingTwoFactor();
      throw new DomainError("Verification is not available for this account. Please sign in again.");
    }
    const valid = verifyTotp(decryptSecret(user.totpSecret), code);
    if (!valid) {
      await writeAudit({ actor: { id: user.id, email: user.email }, action: "LOGIN_2FA_FAILED", entityType: "User", entityId: user.id, summary: "Invalid TOTP code" });
      throw new DomainError("That code is not valid. Check your authenticator app and try again.");
    }
    await clearPendingTwoFactor();
    await prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } });
    await createSession(user.id, { twoFactorVerified: true, isStaff: true });
    await writeAudit({ actor: { id: user.id, email: user.email }, action: "STAFF_LOGIN_2FA", entityType: "User", entityId: user.id, summary: "Signed in with two-factor authentication" });
    destination = sanitizeRedirect(nextRaw, "/admin");
    if (destination.startsWith("/account")) destination = "/admin";
  } catch (error) {
    return toFailure(error);
  }
  redirect(destination);
}

export async function logoutAction(): Promise<ActionResult> {
  const user = await getSessionUser();
  await destroyCurrentSession();
  if (user) {
    await writeAudit({ actor: { id: user.id, email: user.email }, action: "LOGOUT", entityType: "User", entityId: user.id, summary: "Signed out" });
  }
  redirect("/");
}

export async function forgotPasswordAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const meta = await getRequestMeta();
  try {
    const email = emailSchema.parse(formString(formData, "email"));
    const limit = rateLimit(`forgot:${meta.ip ?? "unknown"}`, RATE_LIMITS.FORGOT_PASSWORD.limit, RATE_LIMITS.FORGOT_PASSWORD.windowMs);
    if (!limit.success) throw new DomainError("Too many reset requests. Please try again later.");
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, name: true, deletedAt: true } });
    if (user && !user.deletedAt) {
      const token = randomToken(32);
      await prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash: sha256Hex(token), expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
      });
      const link = `${siteUrl()}/reset-password?token=${token}`;
      void sendEmail({
        to: user.email,
        subject: "Reset your Voltora password",
        text: `Hi ${user.name},\n\nUse the link below within the next hour to set a new password:\n${link}\n\nIf you did not request this, you can ignore this email.\n\nVoltora`,
      });
    }
  } catch (error) {
    return toFailure(error);
  }
  return {
    ok: true,
    message: "If an account exists for that email, a password reset link is on its way. In local development without SMTP, the link is printed in the server log.",
  };
}

const resetSchema = z
  .object({
    token: z.string().min(20, "Reset link is incomplete"),
    password: z.string().min(PASSWORD_MIN_LENGTH).max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] });

export async function resetPasswordAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const meta = await getRequestMeta();
  try {
    const limit = rateLimit(`reset:${meta.ip ?? "unknown"}`, RATE_LIMITS.RESET_PASSWORD.limit, RATE_LIMITS.RESET_PASSWORD.windowMs);
    if (!limit.success) throw new DomainError("Too many attempts. Please try again later.");
    const data = resetSchema.parse({
      token: formString(formData, "token"),
      password: formString(formData, "password"),
      confirmPassword: formString(formData, "confirmPassword"),
    });
    const problem = passwordProblem(data.password);
    if (problem) throw new DomainError(problem);
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: sha256Hex(data.token) },
      include: { user: { select: { id: true, email: true, deletedAt: true } } },
    });
    if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now() || record.user.deletedAt) {
      throw new DomainError("This reset link is invalid or has expired. Request a new one.");
    }
    const passwordHash = await hashPassword(data.password);
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null } }),
      prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      prisma.passwordResetToken.updateMany({ where: { userId: record.userId, usedAt: null }, data: { usedAt: new Date() } }),
    ]);
    await revokeOtherSessions(record.userId);
    await writeAudit({ actor: { id: record.user.id, email: record.user.email }, action: "PASSWORD_RESET", entityType: "User", entityId: record.userId, summary: "Password reset via email link" });
  } catch (error) {
    return toFailure(error);
  }
  redirect("/login?reset=1");
}

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] });

export async function changePasswordAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const sessionUser = await getSessionUser();
    if (!sessionUser) throw new DomainError("Sign in required");
    const user = await prisma.user.findUnique({ where: { id: sessionUser.id } });
    if (!user) throw new DomainError("Sign in required");
    const data = changePasswordSchema.parse({
      currentPassword: formString(formData, "currentPassword"),
      newPassword: formString(formData, "newPassword"),
      confirmPassword: formString(formData, "confirmPassword"),
    });
    const ok = await verifyPassword(user.passwordHash, data.currentPassword);
    if (!ok) throw new DomainError("Your current password is incorrect");
    if (data.newPassword === data.currentPassword) throw new DomainError("Choose a password different from your current one");
    const problem = passwordProblem(data.newPassword);
    if (problem) throw new DomainError(problem);
    const passwordHash = await hashPassword(data.newPassword);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    const revoked = await revokeOtherSessions(user.id, sessionUser.sessionId);
    await writeAudit({ actor: { id: user.id, email: user.email }, action: "PASSWORD_CHANGED", entityType: "User", entityId: user.id, summary: `Password changed; ${revoked} other session(s) signed out` });
    return { ok: true, message: `Password updated. ${revoked > 0 ? `${revoked} other session(s) were signed out.` : ""}`.trim() };
  } catch (error) {
    return toFailure(error);
  }
}

export async function setup2faBeginAction(): Promise<ActionResult> {
  try {
    const user = await getSessionUser();
    if (!user) throw new DomainError("Sign in required");
    if (!user.isStaff) throw new DomainError("Two-factor authentication is available for staff accounts only");
    const secret = generateTotpSecret();
    await prisma.user.update({ where: { id: user.id }, data: { totpSecret: encryptSecret(secret), totpEnabled: false } });
    await writeAudit({ actor: user, action: "TWO_FACTOR_SETUP_STARTED", entityType: "User", entityId: user.id, summary: "New authenticator secret generated" });
    revalidatePath("/account/security");
    return { ok: true, message: "Authenticator secret generated. Scan the QR code or enter the setup key, then confirm with a 6-digit code." };
  } catch (error) {
    return toFailure(error);
  }
}

export async function enable2faAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  let done = false;
  try {
    const user = await getSessionUser();
    if (!user) throw new DomainError("Sign in required");
    if (!user.isStaff) throw new DomainError("Two-factor authentication is available for staff accounts only");
    const row = await prisma.user.findUnique({ where: { id: user.id }, select: { totpSecret: true, totpEnabled: true } });
    if (!row?.totpSecret) throw new DomainError("Generate an authenticator secret first");
    if (row.totpEnabled) throw new DomainError("Two-factor authentication is already enabled");
    const code = formString(formData, "code").replace(/\s+/g, "");
    if (!verifyTotp(decryptSecret(row.totpSecret), code)) throw new DomainError("That code is not valid. Check your authenticator app and try again.");
    await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true } });
    await markSessionVerified(user.sessionId);
    await writeAudit({ actor: user, action: "TWO_FACTOR_ENABLED", entityType: "User", entityId: user.id, summary: "Authenticator 2FA enabled" });
    done = true;
  } catch (error) {
    return toFailure(error);
  }
  if (done) redirect("/admin");
  return { ok: true };
}

export async function disable2faAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const user = await getSessionUser();
    if (!user) throw new DomainError("Sign in required");
    if (!user.isStaff) throw new DomainError("Two-factor authentication is available for staff accounts only");
    const row = await prisma.user.findUnique({ where: { id: user.id }, select: { totpSecret: true, totpEnabled: true, passwordHash: true } });
    if (!row?.totpSecret || !row.totpEnabled) throw new DomainError("Two-factor authentication is not enabled");
    const password = formString(formData, "password");
    if (!(await verifyPassword(row.passwordHash, password))) throw new DomainError("Your password is incorrect");
    const code = formString(formData, "code").replace(/\s+/g, "");
    if (!verifyTotp(decryptSecret(row.totpSecret), code)) throw new DomainError("That authenticator code is not valid");
    await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: false, totpSecret: null } });
    await writeAudit({ actor: user, action: "TWO_FACTOR_DISABLED", entityType: "User", entityId: user.id, summary: "Authenticator 2FA disabled" });
    revalidatePath("/account/security");
    return { ok: true, message: "Two-factor authentication disabled. Staff dashboard access will require setting it up again." };
  } catch (error) {
    return toFailure(error);
  }
}

export async function revokeOtherSessionsAction(): Promise<ActionResult> {
  try {
    const user = await getSessionUser();
    if (!user) throw new DomainError("Sign in required");
    const count = await revokeOtherSessions(user.id, user.sessionId);
    await writeAudit({ actor: user, action: "SESSIONS_REVOKED", entityType: "User", entityId: user.id, summary: `${count} other session(s) revoked` });
    revalidatePath("/account/security");
    return { ok: true, message: count > 0 ? `${count} other session(s) signed out.` : "No other active sessions were found." };
  } catch (error) {
    return toFailure(error);
  }
}
