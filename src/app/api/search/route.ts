import { NextResponse, type NextRequest } from "next/server";
import { searchSuggestions } from "@/lib/catalog";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip") ?? "unknown";
  const limit = rateLimit(`search:${ip}`, RATE_LIMITS.SEARCH.limit, RATE_LIMITS.SEARCH.windowMs);
  if (!limit.success) {
    return NextResponse.json({ items: [] }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
  }
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ items: [] });
  try {
    const items = await searchSuggestions(q, 6);
    return NextResponse.json({ items });
  } catch (error) {
    console.error("[api/search] failed", error);
    return NextResponse.json({ items: [] }, { status: 500 });
  }
}
