import "server-only";
import type { Prisma } from "@prisma/client";

/** Order statuses that represent captured revenue (payment received, not refunded). */
export const REVENUE_ORDER_STATUSES = ["PAID", "PROCESSING", "PACKED", "SHIPPED", "DELIVERED", "COMPLETED"] as const;

export const JAKARTA_TZ = "Asia/Jakarta";

export function dayKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: JAKARTA_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function shortDayLabel(key: string): string {
  const [, m, d] = key.split("-");
  return `${d}/${m}`;
}

export function jakartaDateParts(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: JAKARTA_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** Start (00:00 WIB) of a month relative to the current Jakarta month. */
export function jakartaMonthStart(offsetMonths = 0, now = new Date()): Date {
  const { year, month } = jakartaDateParts(now);
  const total = year * 12 + (month - 1) + offsetMonths;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return new Date(`${y}-${String(m).padStart(2, "0")}-01T00:00:00+07:00`);
}

/** Parses a yyyy-mm-dd string as start of day in Jakarta. Returns null when invalid. */
export function parseJakartaDate(value: string | undefined | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00+07:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

export function revenueOrderWhere(range?: { from: Date; toExclusive: Date }): Prisma.OrderWhereInput {
  return {
    status: { in: [...REVENUE_ORDER_STATUSES] },
    paidAt: range ? { gte: range.from, lt: range.toExclusive } : { not: null },
  };
}
