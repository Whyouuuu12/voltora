import { NextResponse, type NextRequest } from "next/server";
import { expirePendingOrders } from "@/lib/order-service";
import { safeEqual } from "@/lib/crypto";

export const dynamic = "force-dynamic";

/**
 * Scheduled job endpoint (Vercel Cron or any external scheduler).
 * Call with: Authorization: Bearer <CRON_SECRET>
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "cron_not_configured" }, { status: 500 });
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token || !safeEqual(token, secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await expirePendingOrders();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron/expire-orders] failed", error);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
