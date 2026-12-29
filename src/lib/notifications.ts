import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import type { NotificationType } from "./types";
import { sendEmail } from "./email";

type Db = typeof prisma | Prisma.TransactionClient;

export interface NotificationPayload {
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
}

export async function notifyUser(db: Db, userId: string, payload: NotificationPayload): Promise<void> {
  await db.notification.create({
    data: {
      userId,
      type: payload.type,
      title: payload.title,
      message: payload.message,
      link: payload.link ?? null,
    },
  });
}

export async function notifyRoles(
  roleNames: string[],
  payload: NotificationPayload,
  db: Db = prisma,
): Promise<void> {
  const users = await db.user.findMany({
    where: {
      status: "ACTIVE",
      deletedAt: null,
      roles: { some: { role: { name: { in: roleNames } } } },
    },
    select: { id: true },
  });
  if (users.length === 0) return;
  await db.notification.createMany({
    data: users.map((u) => ({
      userId: u.id,
      type: payload.type,
      title: payload.title,
      message: payload.message,
      link: payload.link ?? null,
    })),
  });
}

export const ADMIN_ROLES = ["SUPER_ADMIN", "ADMIN"];
export const FULFILLMENT_ROLES = ["SUPER_ADMIN", "ADMIN", "WAREHOUSE_STAFF"];
export const SUPPORT_ROLES = ["SUPER_ADMIN", "ADMIN", "CUSTOMER_SERVICE"];

export async function notifyAdmins(payload: NotificationPayload, db: Db = prisma): Promise<void> {
  await notifyRoles(ADMIN_ROLES, payload, db);
}

/** In-app notification + transactional email, with failures isolated. */
export async function emailUser(to: string, subject: string, text: string): Promise<void> {
  try {
    await sendEmail({ to, subject, text });
  } catch (error) {
    console.error("[notify] email step failed", error);
  }
}

export async function notifyAdminsWithEmail(
  payload: NotificationPayload,
  db: Db = prisma,
  sendEmailToAdmins = true,
): Promise<void> {
  await notifyRoles(ADMIN_ROLES, payload, db);
  if (!sendEmailToAdmins) return;
  try {
    const admins = await db.user.findMany({
      where: { status: "ACTIVE", deletedAt: null, roles: { some: { role: { name: { in: ADMIN_ROLES } } } } },
      select: { email: true },
    });
    for (const admin of admins) {
      void sendEmail({ to: admin.email, subject: `[Voltora] ${payload.title}`, text: payload.message });
    }
  } catch (error) {
    console.error("[notify] admin email step failed", error);
  }
}
