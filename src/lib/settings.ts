import { cache } from "react";
import { prisma } from "./db";

export interface StoreSettings {
  name: string;
  tagline: string;
  email: string;
  phone: string;
  address: string;
  logoUrl: string;
}

export interface TaxSettings {
  enabled: boolean;
  ratePercent: number;
  label: string;
}

export interface PaymentSettings {
  expiryMinutes: number;
  instructions: string;
}

export interface NotificationSettings {
  emailEnabled: boolean;
}

export interface AppSettings {
  store: StoreSettings;
  tax: TaxSettings;
  payment: PaymentSettings;
  notifications: NotificationSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
  store: {
    name: "Voltora",
    tagline: "Electronics for work, study, and play",
    email: "support@voltora.example",
    phone: "+62 21 5000 1234",
    address: "Jl. Jend. Sudirman Kav. 52, Jakarta Selatan 12190, Indonesia",
    logoUrl: "",
  },
  tax: { enabled: true, ratePercent: 11, label: "PPN" },
  payment: {
    expiryMinutes: 60,
    instructions:
      "Complete payment before the deadline shown on your order. Bank transfers, e-wallets and QRIS are verified automatically by the payment gateway.",
  },
  notifications: { emailEnabled: false },
};

function mergeSection<T extends object>(defaults: T, value: unknown): T {
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaults;
  const merged = { ...defaults } as Record<string, unknown>;
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (key in defaults && val !== null && val !== undefined) merged[key] = val;
  }
  return merged as T;
}

/** Loads store configuration from the settings table, merged over defaults. Cached per request. */
export const getSettings = cache(async (): Promise<AppSettings> => {
  try {
    const rows = await prisma.setting.findMany();
    const map = new Map(rows.map((row) => [row.key, row.value]));
    return {
      store: mergeSection(DEFAULT_SETTINGS.store, map.get("store")),
      tax: mergeSection(DEFAULT_SETTINGS.tax, map.get("tax")),
      payment: mergeSection(DEFAULT_SETTINGS.payment, map.get("payment")),
      notifications: mergeSection(DEFAULT_SETTINGS.notifications, map.get("notifications")),
    };
  } catch (error) {
    console.error("[settings] failed to load, using defaults", error);
    return DEFAULT_SETTINGS;
  }
});

export async function updateSetting(key: keyof AppSettings, value: unknown, updatedById: string): Promise<void> {
  await prisma.setting.upsert({
    where: { key },
    create: { key, value: value as object, updatedById },
    update: { value: value as object, updatedById },
  });
}

export function effectiveExpiryMinutes(settings: AppSettings): number {
  const envValue = Number(process.env.PAYMENT_EXPIRY_MINUTES);
  if (Number.isFinite(envValue) && envValue >= 5 && envValue <= 1440) return Math.floor(envValue);
  const settingValue = Number(settings.payment.expiryMinutes);
  if (Number.isFinite(settingValue) && settingValue >= 5 && settingValue <= 1440) return Math.floor(settingValue);
  return 60;
}
