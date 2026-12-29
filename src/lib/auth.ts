import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import { STAFF_ROLES, type UserStatus } from "./types";
import type { PermissionKey } from "./permissions";
import { getRequestMeta, hmacSha256, randomToken, safeEqual, sha256Hex } from "./security";

export const SESSION_COOKIE = "voltora_session";
export const PENDING_2FA_COOKIE = "voltora_2fa";

const STAFF_SESSION_MS = 8 * 60 * 60 * 1000;
const CUSTOMER_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const PENDING_2FA_MS = 10 * 60 * 1000;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  status: UserStatus;
  roles: string[];
  permissions: string[];
  isStaff: boolean;
  twoFactorVerified: boolean;
  sessionId: string;
  totpEnabled: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}

export function isStaffRole(role: string): boolean {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

/**
 * Resolves the signed-in user from the session cookie. Permissions come from
 * the database (role_permissions), never from anything the browser sends.
 */
export const getSessionUser = cache(async (): Promise<AuthUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256Hex(token) },
    include: {
      user: {
        include: {
          roles: {
            include: {
              role: {
                include: {
                  permissions: { include: { permission: { select: { key: true } } } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!session) return null;
  if (session.revokedAt || session.expiresAt.getTime() <= Date.now()) return null;
  const user = session.user;
  if (user.deletedAt || user.status !== "ACTIVE") return null;

  const roles = user.roles.map((r) => r.role.name);
  const permissionSet = new Set<string>();
  for (const userRole of user.roles) {
    for (const rp of userRole.role.permissions) permissionSet.add(rp.permission.key);
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    status: user.status,
    roles,
    permissions: [...permissionSet].sort(),
    isStaff: roles.some(isStaffRole),
    twoFactorVerified: session.twoFactorVerified,
    sessionId: session.id,
    totpEnabled: user.totpEnabled,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
});

export async function createSession(
  userId: string,
  options: { twoFactorVerified: boolean; isStaff: boolean },
): Promise<{ sessionId: string }> {
  const meta = await getRequestMeta();
  const token = randomToken(32);
  const lifetime = options.isStaff ? STAFF_SESSION_MS : CUSTOMER_SESSION_MS;
  const expiresAt = new Date(Date.now() + lifetime);

  const session = await prisma.$transaction(async (tx) => {
    const created = await tx.session.create({
      data: {
        userId,
        tokenHash: sha256Hex(token),
        twoFactorVerified: options.twoFactorVerified,
        expiresAt,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    if (options.isStaff) {
      await tx.adminSession.create({
        data: {
          userId,
          sessionId: created.id,
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
          expiresAt,
        },
      });
    }
    return created;
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });

  return { sessionId: session.id };
}

export async function destroyCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    const session = await prisma.session.findUnique({ where: { tokenHash: sha256Hex(token) }, select: { id: true } });
    if (session) {
      await prisma.$transaction([
        prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } }),
        prisma.adminSession.updateMany({ where: { sessionId: session.id, logoutAt: null }, data: { logoutAt: new Date() } }),
      ]);
    }
  }
  cookieStore.delete(SESSION_COOKIE);
}

export async function revokeOtherSessions(userId: string, keepSessionId?: string): Promise<number> {
  const now = new Date();
  const where = { userId, revokedAt: null, ...(keepSessionId ? { id: { not: keepSessionId } } : {}) };
  const sessions = await prisma.session.findMany({ where, select: { id: true } });
  if (sessions.length === 0) return 0;
  const ids = sessions.map((s) => s.id);
  await prisma.$transaction([
    prisma.session.updateMany({ where: { id: { in: ids } }, data: { revokedAt: now } }),
    prisma.adminSession.updateMany({ where: { sessionId: { in: ids }, logoutAt: null }, data: { logoutAt: now } }),
  ]);
  return ids.length;
}

export async function markSessionVerified(sessionId: string): Promise<void> {
  await prisma.session.update({ where: { id: sessionId }, data: { twoFactorVerified: true } });
}

export async function deleteSessionById(sessionId: string, userId: string): Promise<void> {
  const now = new Date();
  await prisma.$transaction([
    prisma.session.updateMany({ where: { id: sessionId, userId }, data: { revokedAt: now } }),
    prisma.adminSession.updateMany({ where: { sessionId, logoutAt: null }, data: { logoutAt: now } }),
  ]);
}

// --- Pending two-factor login (short-lived signed cookie, no DB row needed) ---

export async function setPendingTwoFactor(userId: string): Promise<void> {
  const exp = Date.now() + PENDING_2FA_MS;
  const payload = `${userId}.${exp}.${randomToken(8)}`;
  const token = `${payload}.${hmacSha256(payload)}`;
  const cookieStore = await cookies();
  cookieStore.set(PENDING_2FA_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(PENDING_2FA_MS / 1000),
  });
}

export async function readPendingTwoFactor(): Promise<string | null> {
  const token = (await cookies()).get(PENDING_2FA_COOKIE)?.value;
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [userId, exp, nonce, sig] = parts as [string, string, string, string];
  const expected = hmacSha256(`${userId}.${exp}.${nonce}`);
  if (!safeEqual(sig, expected)) return null;
  if (Number(exp) <= Date.now()) return null;
  return userId;
}

export async function clearPendingTwoFactor(): Promise<void> {
  (await cookies()).delete(PENDING_2FA_COOKIE);
}

// --- Guards ---

export class AuthError extends Error {
  constructor(
    message: string,
    public code: "UNAUTHENTICATED" | "FORBIDDEN" | "TWO_FACTOR_REQUIRED" = "FORBIDDEN",
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export async function requireUser(nextPath = "/account"): Promise<AuthUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return user;
}

/** Page guard for /admin/*. Checks role, mandatory 2FA for staff, and optional permission. */
export async function requireStaffPage(permission?: PermissionKey): Promise<AuthUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/admin");
  if (!user.isStaff) redirect("/account");
  if (!user.twoFactorVerified) redirect("/account/security?setup2fa=1");
  if (permission && !user.permissions.includes(permission)) redirect("/admin?denied=1");
  return user;
}

/** Server action guard: throws AuthError, never redirects. */
export async function authorize(permission: PermissionKey): Promise<AuthUser> {
  const user = await getSessionUser();
  if (!user) throw new AuthError("Sign in required", "UNAUTHENTICATED");
  if (!user.isStaff) throw new AuthError("You do not have access to that action", "FORBIDDEN");
  if (!user.twoFactorVerified) throw new AuthError("Two-factor authentication is required", "TWO_FACTOR_REQUIRED");
  if (!user.permissions.includes(permission)) throw new AuthError("You do not have permission to do that", "FORBIDDEN");
  return user;
}

export async function authorizeCustomer(): Promise<AuthUser> {
  const user = await getSessionUser();
  if (!user) throw new AuthError("Sign in required", "UNAUTHENTICATED");
  return user;
}
