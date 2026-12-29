import { headers } from "next/headers";

export * from "./crypto";

export async function getRequestMeta(): Promise<{ ip: string | null; userAgent: string | null }> {
  try {
    const h = await headers();
    const forwarded = h.get("x-forwarded-for");
    const ip = forwarded ? forwarded.split(",")[0]!.trim() : h.get("x-real-ip");
    return { ip: ip || null, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
  } catch {
    return { ip: null, userAgent: null };
  }
}

/** Server actions in Next.js already check Origin against Host. Route handlers use this helper. */
export async function isSameOriginRequest(): Promise<boolean> {
  const h = await headers();
  const origin = h.get("origin");
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const host = h.get("x-forwarded-host") ?? h.get("host");
    return !!host && originHost === host.split(",")[0]!.trim();
  } catch {
    return false;
  }
}
