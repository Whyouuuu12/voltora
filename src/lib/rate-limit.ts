interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitResult {
  success: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const globalStore = globalThis as unknown as { __voltoraRateLimit?: Map<string, Bucket> };
const store: Map<string, Bucket> = (globalStore.__voltoraRateLimit ??= new Map());

/**
 * Fixed-window limiter held in process memory. It protects a single Node.js
 * instance (local, single container). For multi-instance deployments put a
 * shared Redis/Upstash limiter behind the same function signature.
 */
export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  if (store.size > 5000) {
    for (const [k, v] of store) if (v.resetAt <= now) store.delete(k);
  }
  const entry = store.get(key);
  if (!entry || entry.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { success: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
  }
  if (entry.count >= limit) {
    return { success: false, remaining: 0, retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  entry.count += 1;
  return { success: true, remaining: Math.max(0, limit - entry.count), retryAfterSeconds: 0 };
}

export function resetRateLimit(key: string): void {
  store.delete(key);
}

export const RATE_LIMITS = {
  LOGIN_IP: { limit: 20, windowMs: 10 * 60 * 1000 },
  LOGIN_EMAIL: { limit: 6, windowMs: 15 * 60 * 1000 },
  REGISTER: { limit: 5, windowMs: 60 * 60 * 1000 },
  FORGOT_PASSWORD: { limit: 5, windowMs: 30 * 60 * 1000 },
  RESET_PASSWORD: { limit: 10, windowMs: 30 * 60 * 1000 },
  TWO_FACTOR: { limit: 10, windowMs: 10 * 60 * 1000 },
  CHECKOUT: { limit: 12, windowMs: 10 * 60 * 1000 },
  SEARCH: { limit: 90, windowMs: 60 * 1000 },
  REVIEW: { limit: 10, windowMs: 60 * 60 * 1000 },
  WEBHOOK: { limit: 300, windowMs: 60 * 1000 },
  NEWSLETTER: { limit: 5, windowMs: 60 * 60 * 1000 },
  UPLOAD: { limit: 60, windowMs: 60 * 1000 },
} as const;
