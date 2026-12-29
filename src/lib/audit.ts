import { prisma } from "./db";
import { getRequestMeta } from "./security";

export interface AuditInput {
  actor?: { id: string; email: string } | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary?: string | null;
  metadata?: Record<string, unknown> | null;
}

/** Writes an admin/customer action to audit_logs. Never throws into callers. */
export async function writeAudit(input: AuditInput): Promise<void> {
  try {
    const meta = await getRequestMeta();
    await prisma.auditLog.create({
      data: {
        actorId: input.actor?.id ?? null,
        actorEmail: input.actor?.email ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summary: input.summary ?? null,
        metadata: input.metadata ? (input.metadata as object) : undefined,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });
  } catch (error) {
    console.error("[audit] failed to write log", input.action, error);
  }
}

/** Writes an audit row inside an existing transaction. */
export async function writeAuditTx(
  tx: Pick<typeof prisma, "auditLog">,
  input: AuditInput,
): Promise<void> {
  let ip: string | null = null;
  let userAgent: string | null = null;
  try {
    const meta = await getRequestMeta();
    ip = meta.ip;
    userAgent = meta.userAgent;
  } catch {
    // outside a request scope (seed / scripts)
  }
  await tx.auditLog.create({
    data: {
      actorId: input.actor?.id ?? null,
      actorEmail: input.actor?.email ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      summary: input.summary ?? null,
      metadata: input.metadata ? (input.metadata as object) : undefined,
      ipAddress: ip,
      userAgent,
    },
  });
}
