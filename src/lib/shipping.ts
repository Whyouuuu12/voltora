import { prisma } from "./db";

export interface ShippingMethodView {
  code: string;
  name: string;
  description: string | null;
  cost: number;
  etaMinDays: number;
  etaMaxDays: number;
}

export function shippingEtaLabel(method: Pick<ShippingMethodView, "etaMinDays" | "etaMaxDays">): string {
  if (method.etaMinDays === method.etaMaxDays) return `${method.etaMinDays} day${method.etaMinDays === 1 ? "" : "s"}`;
  return `${method.etaMinDays} to ${method.etaMaxDays} days`;
}

export async function getActiveShippingMethods(): Promise<ShippingMethodView[]> {
  const methods = await prisma.shippingMethod.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { cost: "asc" }],
    select: { code: true, name: true, description: true, cost: true, etaMinDays: true, etaMaxDays: true },
  });
  return methods;
}

export async function getAllShippingMethods() {
  return prisma.shippingMethod.findMany({ orderBy: [{ sortOrder: "asc" }, { cost: "asc" }] });
}
