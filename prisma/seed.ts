import "dotenv/config";
import { PrismaClient, type CouponType, type OrderStatus, type PaymentStatus, type Prisma } from "@prisma/client";
import { writeCatalogArt } from "./art";
import { BRANDS, CATEGORIES, PRODUCTS, type SeedProduct } from "./catalog";
import { hashPassword } from "../src/lib/password";
import { PERMISSION_DEFINITIONS, ROLE_PERMISSIONS } from "../src/lib/permissions";
import { calculateOrderTotals, computeCouponDiscount, effectivePrice } from "../src/lib/pricing";
import { encryptSecret } from "../src/lib/crypto";

const prisma = new PrismaClient();

const STAFF_PASSWORD = process.env.SEED_STAFF_PASSWORD ?? "VoltoraStaff#2026";
const CUSTOMER_PASSWORD = process.env.SEED_CUSTOMER_PASSWORD ?? "Customer#2026";

// Development-only TOTP seeds so staff accounts can sign in locally.
// Rotate or disable these before any shared or production deployment.
const STAFF_TOTP = {
  superadmin: "JBSWY3DPEHPK3PXP",
  admin: "KRSXG5CTMVRXEZLU",
  warehouse: "MFRGGZDFMZTWQ2LK",
  cs: "NBSWY3DPFQQHO33S",
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const ROLE_DESCRIPTIONS: Record<string, string> = {
  SUPER_ADMIN: "Full access, staff and role management, system settings",
  ADMIN: "Catalog, orders, customers, promotions, reports",
  WAREHOUSE_STAFF: "Inventory, packing and shipping updates",
  CUSTOMER_SERVICE: "Customer and order assistance, review moderation, cancellations",
  CUSTOMER: "Storefront customer account",
};

type SeedOrderStatus =
  | "PAID"
  | "PROCESSING"
  | "PACKED"
  | "SHIPPED"
  | "DELIVERED"
  | "COMPLETED"
  | "PENDING_PAYMENT"
  | "CANCELLED";

interface OrderSpec {
  status: SeedOrderStatus;
  placedAt: Date;
  customerIndex: number;
  items: { slug: string; quantity: number }[];
  couponCode?: string;
  shippingCode: "REGULAR" | "EXPRESS" | "SAMEDAY";
  paymentType: string;
  expiresAt?: Date;
}

const DEDUCTING_STATUSES: SeedOrderStatus[] = ["PAID", "PROCESSING", "PACKED", "SHIPPED", "DELIVERED", "COMPLETED"];

const HISTORY_SETS: string[][] = [
  ["apple-iphone-15-128gb"],
  ["samsung-galaxy-s24-256gb", "logitech-mx-master-3s"],
  ["asus-rog-strix-g16-2024"],
  ["samsung-odyssey-g5-27-qhd-165hz"],
  ["sony-playstation-5-slim-digital"],
  ["tp-link-archer-ax55"],
  ["xiaomi-robot-vacuum-s10"],
  ["xiaomi-redmi-note-13-pro-8-256"],
  ["lenovo-ideapad-slim-5-14"],
  ["logitech-g435-lightspeed-headset"],
  ["canon-pixma-g3770"],
  ["samsung-43-crystal-uhd-du7000"],
  ["acer-aspire-5-15", "logitech-mx-keys-s"],
  ["kingston-fury-beast-32gb-ddr5-6000"],
  ["asus-dual-rtx-4060-ti-8gb"],
  ["lg-ultragear-24-180hz"],
  ["epson-ecotank-l3250"],
  ["anker-737-power-bank-24000mah"],
  ["dell-ultrasharp-u2723qe-4k"],
  ["philips-air-fryer-hd9252"],
  ["microsoft-xbox-series-s-512gb"],
  ["amd-ryzen-7-7800x3d"],
  ["tp-link-deco-x50-2-pack"],
  ["hp-victus-15l-gaming-desktop"],
  ["apple-mac-mini-m4-256gb"],
  ["dell-optiplex-7010-sff"],
  ["hp-laserjet-m111w"],
  ["asus-rt-ax57"],
];
const HISTORY_OFFSETS_DAYS = [55, 51, 47, 43, 39, 35, 31, 27, 24, 20, 16, 13, 10, 7, 5, 3];

const REVIEW_POOL: Record<string, { rating: number; title: string; comment: string }[]> = {
  "apple-iphone-15-128gb": [
    { rating: 5, title: "Battery easily lasts a full day", comment: "USB-C finally, and the camera handles indoor shots well. Delivery arrived in two days with sealed packaging." },
    { rating: 4, title: "Clear upgrade from my old phone", comment: "Moved from an iPhone 12 and the difference in speed and low light photos is obvious. Face ID is faster too." },
  ],
  "samsung-galaxy-s24-256gb": [
    { rating: 5, title: "Compact without cutting corners", comment: "The size is comfortable for one-handed use and the screen stays readable in direct sunlight." },
  ],
  "asus-rog-strix-g16-2024": [
    { rating: 5, title: "Runs cool during long sessions", comment: "Played for four hours straight, temperatures stayed reasonable and the fans are not loud at balanced mode." },
    { rating: 4, title: "Heavy but worth it", comment: "It is a 2.5 kg laptop, so plan for a large backpack. Performance and the screen are excellent." },
  ],
  "samsung-odyssey-g5-27-qhd-165hz": [
    { rating: 5, title: "Sharp and smooth", comment: "165Hz on QHD looks great for games and spreadsheets alike. The curve took a day to get used to." },
  ],
  "sony-playstation-5-slim-digital": [
    { rating: 5, title: "Fast loading, quiet fan", comment: "Setup took ten minutes and games load almost instantly. The DualSense triggers are a nice touch." },
  ],
  "tp-link-archer-ax55": [
    { rating: 5, title: "Stable Wi-Fi across the house", comment: "Signal reaches the back bedroom now, and the Tether app made setup simple." },
  ],
  "xiaomi-robot-vacuum-s10": [
    { rating: 4, title: "Good daily cleaner", comment: "Picks up hair and dust well. The mop function is best for light spills only." },
  ],
  "xiaomi-redmi-note-13-pro-8-256": [
    { rating: 5, title: "Excellent value", comment: "The 200MP camera is more than enough for social media and the battery gets me through a full day of use." },
  ],
  "lenovo-ideapad-slim-5-14": [
    { rating: 5, title: "Light and quiet", comment: "Carried it to campus every day for a month with no complaints. Keyboard is comfortable for long typing." },
  ],
  "logitech-g435-lightspeed-headset": [
    { rating: 4, title: "Light enough to forget", comment: "Microphone is clear on voice chat. Battery lasts about the advertised 18 hours." },
  ],
  "logitech-mx-master-3s": [
    { rating: 5, title: "Made for long work days", comment: "The scroll wheel is addictive and the quiet clicks are a real upgrade in a shared office." },
  ],
  "logitech-mx-keys-s": [
    { rating: 4, title: "Comfortable typing", comment: "Backlight is subtle and the battery lasts through the work week." },
  ],
  "canon-pixma-g3770": [
    { rating: 4, title: "Cheap prints", comment: "Refill bottles last a long time. Print speed is average but fine for documents." },
  ],
  "samsung-43-crystal-uhd-du7000": [
    { rating: 5, title: "Good bedroom TV", comment: "4K streaming looks sharp and the remote is simple enough for everyone at home." },
  ],
  "anker-737-power-bank-24000mah": [
    { rating: 5, title: "Charges my laptop on the road", comment: "The display is useful for seeing exactly how much charge is left before a flight." },
  ],
  "microsoft-xbox-series-s-512gb": [
    { rating: 4, title: "Great with Game Pass", comment: "Loads fast and stays quiet. The 512GB fills up quickly, so budget for an expansion card." },
  ],
};

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * MINUTE);
}

function dateKey(date: Date): string {
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
}

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_SEED_RESET !== "true") {
    throw new Error("Refusing to reset a production database. Set ALLOW_SEED_RESET=true only if you are sure.");
  }
  const startedAt = Date.now();
  console.info("Seeding Voltora database...");

  const tables = [
    "users", "roles", "permissions", "role_permissions", "user_roles", "customer_profiles", "addresses",
    "categories", "brands", "products", "product_images", "product_specifications", "inventory",
    "inventory_movements", "carts", "cart_items", "wishlists", "wishlist_items", "orders", "order_items",
    "payments", "webhook_events", "shipments", "shipment_events", "coupons", "coupon_usages", "reviews",
    "notifications", "audit_logs", "password_reset_tokens", "admin_sessions", "sessions", "settings",
    "shipping_methods", "return_requests", "newsletter_subscribers",
  ];
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map((t) => `"${t}"`).join(", ")} CASCADE`);

  const now = new Date();

  // --- Roles & permissions -------------------------------------------------
  for (const def of PERMISSION_DEFINITIONS) {
    await prisma.permission.create({ data: { key: def.key, description: def.description, group: def.group } });
  }
  const permissionByKey = new Map((await prisma.permission.findMany()).map((p) => [p.key, p]));
  for (const [roleName, perms] of Object.entries(ROLE_PERMISSIONS)) {
    await prisma.role.create({
      data: {
        name: roleName,
        description: ROLE_DESCRIPTIONS[roleName] ?? roleName,
        isSystem: true,
        permissions: {
          create: perms.map((key) => ({ permission: { connect: { id: permissionByKey.get(key)!.id } } })),
        },
      },
    });
  }
  const roleByName = new Map((await prisma.role.findMany()).map((r) => [r.name, r]));

  // --- Users ----------------------------------------------------------------
  const staffHash = await hashPassword(STAFF_PASSWORD);
  const customerHash = await hashPassword(CUSTOMER_PASSWORD);

  async function createUser(input: {
    email: string;
    name: string;
    passwordHash: string;
    phone: string;
    roleNames: string[];
    totpSecret?: string;
  }) {
    const user = await prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        phone: input.phone,
        passwordHash: input.passwordHash,
        emailVerifiedAt: now,
        totpEnabled: Boolean(input.totpSecret),
        totpSecret: input.totpSecret ? encryptSecret(input.totpSecret) : null,
        roles: { create: input.roleNames.map((name) => ({ roleId: roleByName.get(name)!.id })) },
        profile: { create: { fullName: input.name } },
      },
    });
    return user;
  }

  const superAdmin = await createUser({
    email: "superadmin@voltora.example", name: "Raka Mahendra", passwordHash: staffHash, phone: "+62 811-2000-001",
    roleNames: ["SUPER_ADMIN"], totpSecret: STAFF_TOTP.superadmin,
  });
  const admin = await createUser({
    email: "admin@voltora.example", name: "Nadia Putri", passwordHash: staffHash, phone: "+62 811-2000-002",
    roleNames: ["ADMIN"], totpSecret: STAFF_TOTP.admin,
  });
  const warehouse = await createUser({
    email: "warehouse@voltora.example", name: "Yoga Saputra", passwordHash: staffHash, phone: "+62 811-2000-003",
    roleNames: ["WAREHOUSE_STAFF"], totpSecret: STAFF_TOTP.warehouse,
  });
  const cs = await createUser({
    email: "cs@voltora.example", name: "Intan Permata", passwordHash: staffHash, phone: "+62 811-2000-004",
    roleNames: ["CUSTOMER_SERVICE"], totpSecret: STAFF_TOTP.cs,
  });
  const staffUsers = [superAdmin, admin, warehouse, cs];

  const customerSeed = [
    { email: "budi@example.com", name: "Budi Santoso", phone: "+62 812-3456-7801", address: { label: "Home", line1: "Jl. Kemang Raya No. 12", line2: "RT 04 / RW 02", city: "Jakarta Selatan", province: "DKI Jakarta", postalCode: "12730" } },
    { email: "siti@example.com", name: "Siti Rahma", phone: "+62 813-2211-4455", address: { label: "Home", line1: "Jl. Dago Asri No. 8", line2: undefined, city: "Bandung", province: "Jawa Barat", postalCode: "40135" } },
    { email: "andi@example.com", name: "Andi Wijaya", phone: "+62 856-7788-9900", address: { label: "Office", line1: "Jl. Raya Darmo No. 45", line2: "Lantai 3", city: "Surabaya", province: "Jawa Timur", postalCode: "60264" } },
    { email: "dewi@example.com", name: "Dewi Lestari", phone: "+62 878-1122-3344", address: { label: "Home", line1: "Jl. Kaliurang KM 7 No. 21", line2: undefined, city: "Sleman", province: "DI Yogyakarta", postalCode: "55581" } },
    { email: "rizky@example.com", name: "Rizky Pratama", phone: "+62 821-6655-4433", address: { label: "Home", line1: "Jl. Gatot Subroto No. 77", line2: "Blok B2", city: "Medan", province: "Sumatera Utara", postalCode: "20112" } },
  ];

  const customers: { user: { id: string; email: string; name: string }; address: { id: string; line1: string; line2: string | null; city: string; province: string; postalCode: string; recipientName: string; phone: string } }[] = [];
  for (const c of customerSeed) {
    const user = await createUser({ email: c.email, name: c.name, passwordHash: customerHash, phone: c.phone, roleNames: ["CUSTOMER"] });
    const address = await prisma.address.create({
      data: {
        userId: user.id, label: c.address.label, recipientName: c.name, phone: c.phone, line1: c.address.line1,
        line2: c.address.line2 ?? null, city: c.address.city, province: c.address.province, postalCode: c.address.postalCode, isDefault: true,
      },
    });
    customers.push({
      user: { id: user.id, email: user.email, name: user.name },
      address: { id: address.id, line1: address.line1, line2: address.line2, city: address.city, province: address.province, postalCode: address.postalCode, recipientName: address.recipientName, phone: address.phone },
    });
  }
  // Extra address for the first customer to demonstrate address management.
  await prisma.address.create({
    data: { userId: customers[0]!.user.id, label: "Office", recipientName: "Budi Santoso", phone: "+62 812-3456-7801", line1: "Jl. Jend. Sudirman Kav. 53", line2: "Menara BCA, Lantai 18", city: "Jakarta Pusat", province: "DKI Jakarta", postalCode: "10220", isDefault: false },
  });

  // --- Store settings, shipping, coupons ------------------------------------
  await prisma.setting.createMany({
    data: [
      { key: "store", value: { name: "Voltora", tagline: "Electronics for work, study, and play", email: "support@voltora.example", phone: "+62 21 5000 1234", address: "Jl. Jend. Sudirman Kav. 52, Jakarta Selatan 12190, Indonesia", logoUrl: "" }, updatedById: superAdmin.id },
      { key: "tax", value: { enabled: true, ratePercent: 11, label: "PPN" }, updatedById: superAdmin.id },
      { key: "payment", value: { expiryMinutes: 60, instructions: "Complete payment before the deadline shown on your order. Bank transfers, e-wallets and QRIS are verified automatically by the payment gateway." }, updatedById: superAdmin.id },
      { key: "notifications", value: { emailEnabled: false }, updatedById: superAdmin.id },
    ],
  });

  const shippingMethods = [
    { code: "REGULAR", name: "Regular courier", description: "Delivered by our partner courier within 2 to 4 business days.", cost: 18_000, etaMinDays: 2, etaMaxDays: 4, sortOrder: 1 },
    { code: "EXPRESS", name: "Express courier", description: "Priority handling, delivered within 1 to 2 business days.", cost: 32_000, etaMinDays: 1, etaMaxDays: 2, sortOrder: 2 },
    { code: "SAMEDAY", name: "Same day (Jabodetabek)", description: "Order before 14:00 WIB for delivery the same day in Greater Jakarta.", cost: 45_000, etaMinDays: 1, etaMaxDays: 1, sortOrder: 3 },
  ];
  for (const method of shippingMethods) await prisma.shippingMethod.create({ data: method });
  const shippingByCode = new Map((await prisma.shippingMethod.findMany()).map((m) => [m.code, m]));

  interface CouponSeed { code: string; description: string; type: CouponType; value: number; minPurchase: number; maxDiscount: number | null; startsAt: Date | null; expiresAt: Date | null; usageLimit: number | null; usageLimitPerUser: number }
  const couponSeeds: CouponSeed[] = [
    { code: "HEMAT10", description: "10% off orders above Rp 500.000, maximum discount Rp 1.000.000", type: "PERCENTAGE", value: 10, minPurchase: 500_000, maxDiscount: 1_000_000, startsAt: addMinutes(now, -30 * 24 * 60), expiresAt: addMinutes(now, 60 * 24 * 60), usageLimit: 500, usageLimitPerUser: 2 },
    { code: "TECH50", description: "Rp 50.000 off orders above Rp 1.000.000", type: "FIXED", value: 50_000, minPurchase: 1_000_000, maxDiscount: null, startsAt: addMinutes(now, -14 * 24 * 60), expiresAt: addMinutes(now, 30 * 24 * 60), usageLimit: 200, usageLimitPerUser: 1 },
    { code: "FLASH15", description: "15% off orders above Rp 2.000.000, maximum discount Rp 1.500.000", type: "PERCENTAGE", value: 15, minPurchase: 2_000_000, maxDiscount: 1_500_000, startsAt: addMinutes(now, -3 * 24 * 60), expiresAt: addMinutes(now, 14 * 24 * 60), usageLimit: 50, usageLimitPerUser: 1 },
    { code: "EXPIRED5", description: "Expired 5% sample coupon for testing rejection", type: "PERCENTAGE", value: 5, minPurchase: 100_000, maxDiscount: 100_000, startsAt: addMinutes(now, -20 * 24 * 60), expiresAt: addMinutes(now, -24 * 60), usageLimit: 100, usageLimitPerUser: 1 },
  ];
  for (const c of couponSeeds) await prisma.coupon.create({ data: c });
  const couponByCode = new Map((await prisma.coupon.findMany()).map((c) => [c.code, c]));

  // --- Catalog --------------------------------------------------------------
  const categoryByName = new Map<string, { id: string; slug: string; name: string }>();
  for (const [i, category] of CATEGORIES.entries()) {
    const created = await prisma.category.create({
      data: { name: category.name, slug: category.slug, description: category.description, imageUrl: `/products/category-${category.slug}.svg`, isActive: true, sortOrder: i + 1 },
    });
    categoryByName.set(category.slug, { id: created.id, slug: created.slug, name: created.name });
  }
  const brandBySlug = new Map<string, { id: string }>();
  for (const brand of BRANDS) {
    const created = await prisma.brand.create({
      data: { name: brand.name, slug: brand.slug, description: brand.description, isActive: true },
    });
    brandBySlug.set(brand.slug, { id: created.id });
  }

  interface ProductCtx { id: string; slug: string; name: string; sku: string; price: number; discountPrice: number | null; purchasePrice: number; weightGram: number; seed: SeedProduct }
  const productBySlug = new Map<string, ProductCtx>();
  for (const p of PRODUCTS) {
    const created = await prisma.product.create({
      data: {
        name: p.name, slug: p.slug, sku: p.sku, barcode: `899${String(1000000000 + PRODUCTS.indexOf(p) * 7919).slice(0, 10)}`,
        shortDescription: p.shortDescription, description: p.description,
        categoryId: categoryByName.get(p.categorySlug)!.id, brandId: brandBySlug.get(p.brandSlug)!.id,
        purchasePrice: p.purchasePrice, price: p.price, discountPrice: p.discountPrice ?? null,
        warrantyMonths: p.warrantyMonths, warrantyInfo: p.warrantyInfo ?? null, weightGram: p.weightGram,
        status: "ACTIVE", isFeatured: p.isFeatured ?? false,
        images: { create: [
          { url: `/products/${p.slug}-a.svg`, alt: `${p.name} sample illustration, front view`, sortOrder: 0 },
          { url: `/products/${p.slug}-b.svg`, alt: `${p.name} sample illustration, alternate view`, sortOrder: 1 },
        ] },
        specifications: { create: p.specs.map(([name, value], i) => ({ name, value, sortOrder: i })) },
      },
    });
    productBySlug.set(p.slug, { id: created.id, slug: p.slug, name: p.name, sku: p.sku, price: p.price, discountPrice: p.discountPrice ?? null, purchasePrice: p.purchasePrice, weightGram: p.weightGram, seed: p });
  }

  // --- Orders ---------------------------------------------------------------
  const orderSpecs: OrderSpec[] = [];
  HISTORY_OFFSETS_DAYS.forEach((days, i) => {
    const slugs = HISTORY_SETS[i % HISTORY_SETS.length]!;
    const placedAt = addMinutes(now, -days * 24 * 60 - (i % 5) * 3 * 60);
    const items = slugs.map((slug) => {
      const product = productBySlug.get(slug)!;
      const quantity = product.price < 2_000_000 && i % 6 === 0 ? 2 : 1;
      return { slug, quantity };
    });
    const subtotal = items.reduce((sum, it) => {
      const product = productBySlug.get(it.slug)!;
      return sum + effectivePrice(product.price, product.discountPrice) * it.quantity;
    }, 0);
    let couponCode: string | undefined;
    if (i % 4 === 0) couponCode = "HEMAT10";
    else if (i % 4 === 2 && subtotal >= 1_000_000) couponCode = "TECH50";
    if (i === 11 && subtotal >= 2_000_000) couponCode = "FLASH15";
    orderSpecs.push({ status: "COMPLETED", placedAt, customerIndex: i % customers.length, items, couponCode, shippingCode: i % 3 === 0 ? "EXPRESS" : "REGULAR", paymentType: ["bank_transfer", "qris", "gopay", "echannel"][i % 4]! });
  });

  const pendingExpiresAt = addMinutes(now, 48);
  orderSpecs.push(
    { status: "DELIVERED", placedAt: addMinutes(now, -74 * 60), customerIndex: 0, items: [{ slug: "apple-iphone-15-128gb", quantity: 1 }], couponCode: "HEMAT10", shippingCode: "EXPRESS", paymentType: "bank_transfer" },
    { status: "SHIPPED", placedAt: addMinutes(now, -30 * 60), customerIndex: 1, items: [{ slug: "asus-rog-strix-g16-2024", quantity: 1 }], shippingCode: "REGULAR", paymentType: "bank_transfer" },
    { status: "PACKED", placedAt: addMinutes(now, -10 * 60), customerIndex: 2, items: [{ slug: "tp-link-archer-ax55", quantity: 1 }], shippingCode: "REGULAR", paymentType: "qris" },
    { status: "PROCESSING", placedAt: addMinutes(now, -20 * 60), customerIndex: 3, items: [{ slug: "samsung-odyssey-g5-27-qhd-165hz", quantity: 1 }], shippingCode: "REGULAR", paymentType: "gopay" },
    { status: "PAID", placedAt: addMinutes(now, -6 * 60), customerIndex: 4, items: [{ slug: "logitech-mx-master-3s", quantity: 1 }, { slug: "logitech-mx-keys-s", quantity: 1 }], shippingCode: "REGULAR", paymentType: "echannel" },
    { status: "PENDING_PAYMENT", placedAt: addMinutes(now, -12), customerIndex: 1, items: [{ slug: "sony-playstation-5-slim-digital", quantity: 1 }], shippingCode: "EXPRESS", paymentType: "qris", expiresAt: pendingExpiresAt },
    { status: "CANCELLED", placedAt: addMinutes(now, -26 * 60), customerIndex: 2, items: [{ slug: "xiaomi-redmi-note-13-pro-8-256", quantity: 1 }], shippingCode: "REGULAR", paymentType: "bank_transfer" },
  );

  const soldByProduct = new Map<string, number>();
  const reservedByProduct = new Map<string, number>();
  const couponUseCount = new Map<string, number>();
  for (const spec of orderSpecs) {
    for (const item of spec.items) {
      const key = item.slug;
      if (DEDUCTING_STATUSES.includes(spec.status)) soldByProduct.set(key, (soldByProduct.get(key) ?? 0) + item.quantity);
      if (spec.status === "PENDING_PAYMENT") reservedByProduct.set(key, (reservedByProduct.get(key) ?? 0) + item.quantity);
    }
    if (spec.couponCode) couponUseCount.set(spec.couponCode, (couponUseCount.get(spec.couponCode) ?? 0) + 1);
  }

  interface CompletedItem { orderId: string; orderItemId: string; productSlug: string; productId: string; userId: string; completedAt: Date }
  const completedItems: CompletedItem[] = [];
  const orderIdBySpecIndex: string[] = [];

  for (const [idx, spec] of orderSpecs.entries()) {
    const customer = customers[spec.customerIndex]!;
    const placedAt = spec.placedAt;
    const orderNumber = `VLT-${dateKey(placedAt)}-S${String(idx + 1).padStart(3, "0")}`;
    const lines = spec.items.map((item) => {
      const product = productBySlug.get(item.slug)!;
      const unitPrice = effectivePrice(product.price, product.discountPrice);
      return { product, quantity: item.quantity, unitPrice, lineTotal: unitPrice * item.quantity };
    });
    const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
    const coupon = spec.couponCode ? couponByCode.get(spec.couponCode) : undefined;
    let discount = 0;
    let appliedCoupon: typeof coupon | undefined;
    if (coupon && subtotal >= coupon.minPurchase) {
      discount = computeCouponDiscount(coupon, subtotal);
      appliedCoupon = coupon;
    }
    const method = shippingByCode.get(spec.shippingCode)!;
    const totals = calculateOrderTotals({ subtotal, discount, shippingCost: method.cost, taxEnabled: true, taxRatePercent: 11 });

    const deducts = DEDUCTING_STATUSES.includes(spec.status);
    const paidAt = deducts ? addMinutes(placedAt, 4) : null;
    const packedAt = paidAt && ["PACKED", "SHIPPED", "DELIVERED", "COMPLETED"].includes(spec.status) ? addMinutes(paidAt, 120) : null;
    const shippedAt = packedAt && ["SHIPPED", "DELIVERED", "COMPLETED"].includes(spec.status) ? addMinutes(packedAt, 240) : null;
    const deliveredAt = shippedAt && ["DELIVERED", "COMPLETED"].includes(spec.status) ? addMinutes(shippedAt, 18 * 60) : null;
    const completedAt = deliveredAt && spec.status === "COMPLETED" ? addMinutes(deliveredAt, 300) : null;
    const cancelledAt = spec.status === "CANCELLED" ? addMinutes(placedAt, 60) : null;
    const expiresAt = spec.expiresAt ?? addMinutes(placedAt, 60);

    const order = await prisma.order.create({
      data: {
        orderNumber,
        userId: customer.user.id,
        status: spec.status as OrderStatus,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        shippingCost: totals.shippingCost,
        taxTotal: totals.taxTotal,
        grandTotal: totals.grandTotal,
        couponId: appliedCoupon?.id ?? null,
        couponCode: appliedCoupon?.code ?? null,
        shippingRecipient: customer.address.recipientName,
        shippingPhone: customer.address.phone,
        shippingLine1: customer.address.line1,
        shippingLine2: customer.address.line2,
        shippingCity: customer.address.city,
        shippingProvince: customer.address.province,
        shippingPostalCode: customer.address.postalCode,
        shippingCountry: "Indonesia",
        shippingMethodCode: method.code,
        shippingMethodName: method.name,
        shippingEta: `${method.etaMinDays} to ${method.etaMaxDays} days`,
        expiresAt,
        placedAt,
        createdAt: placedAt,
        paidAt,
        packedAt,
        shippedAt,
        deliveredAt,
        completedAt,
        cancelledAt,
        cancelReason: spec.status === "CANCELLED" ? "Payment expired" : null,
        stockDeductedAt: paidAt,
        stockReleasedAt: cancelledAt,
        items: {
          create: lines.map((l) => ({
            productId: l.product.id, productName: l.product.name, productSku: l.product.sku,
            productImage: `/products/${l.product.slug}-a.svg`, unitPrice: l.unitPrice, purchasePrice: l.product.purchasePrice,
            quantity: l.quantity, lineTotal: l.lineTotal, createdAt: placedAt,
          })),
        },
      },
      include: { items: true },
    });
    orderIdBySpecIndex.push(order.id);

    if (appliedCoupon) {
      await prisma.couponUsage.create({ data: { couponId: appliedCoupon.id, userId: customer.user.id, orderId: order.id, discountAmount: discount, usedAt: paidAt ?? placedAt } });
    }

    const paymentStatus: PaymentStatus = deducts ? "PAID" : spec.status === "PENDING_PAYMENT" ? "PENDING" : "EXPIRED";
    await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: "MIDTRANS",
        status: paymentStatus,
        amount: totals.grandTotal,
        currency: "IDR",
        providerOrderId: `${orderNumber}-SEED`,
        transactionId: `seed-txn-${String(idx + 1).padStart(4, "0")}`,
        paymentType: spec.paymentType,
        paymentChannel: "ALL",
        paidAt,
        expiredAt: expiresAt,
      },
    });

    if (packedAt) {
      const shipmentStatus = deliveredAt ? "DELIVERED" : shippedAt ? "IN_TRANSIT" : "PENDING";
      const weight = lines.reduce((sum, l) => sum + l.product.weightGram * l.quantity, 0);
      const events: { status: string; note: string; location: string; createdAt: Date }[] = [
        { status: "PENDING", note: "Shipment created, waiting for courier pickup", location: "Voltora warehouse, Jakarta", createdAt: packedAt },
      ];
      if (shippedAt) events.push({ status: "PICKED_UP", note: "Parcel picked up by courier", location: "Voltora warehouse, Jakarta", createdAt: shippedAt });
      if (shippedAt && shippedAt.getTime() + 30 * MINUTE < now.getTime()) events.push({ status: "IN_TRANSIT", note: "Parcel in transit to destination city", location: "Sorting center", createdAt: addMinutes(shippedAt, 30) });
      if (deliveredAt) events.push({ status: "DELIVERED", note: "Parcel delivered and signed for", location: customer.address.city, createdAt: deliveredAt });
      await prisma.shipment.create({
        data: {
          orderId: order.id,
          trackingNumber: shippedAt ? `VLT${String(100000 + idx * 7919).slice(0, 8)}ID` : null,
          courier: "Voltora Express",
          service: method.name,
          status: shipmentStatus,
          recipientName: customer.address.recipientName,
          phone: customer.address.phone,
          address: `${customer.address.line1}, ${customer.address.city}, ${customer.address.province} ${customer.address.postalCode}`,
          weightGram: weight,
          cost: method.cost,
          shippedAt,
          deliveredAt,
          createdAt: packedAt,
          events: { create: events },
        },
      });
    }

    if (spec.status === "COMPLETED" && completedAt) {
      for (const item of order.items) {
        completedItems.push({ orderId: order.id, orderItemId: item.id, productSlug: spec.items.find((s) => productBySlug.get(s.slug)!.id === item.productId)!.slug, productId: item.productId, userId: customer.user.id, completedAt });
      }
    }
  }

  for (const [code, count] of couponUseCount) {
    await prisma.coupon.update({ where: { code }, data: { usedCount: count } });
  }

  // --- Inventory, movements (consistent running balances) ---------------------
  const initialAt = addMinutes(now, -70 * 24 * 60);
  let runningQuantity = new Map<string, number>();
  for (const product of PRODUCTS) {
    const ctx = productBySlug.get(product.slug)!;
    const sold = soldByProduct.get(product.slug) ?? 0;
    const reserved = reservedByProduct.get(product.slug) ?? 0;
    const initialQuantity = product.stock + sold + reserved;
    runningQuantity.set(product.slug, initialQuantity);
    await prisma.inventory.create({ data: { productId: ctx.id, quantity: initialQuantity, reserved, minStock: product.minStock ?? 5 } });
    await prisma.inventoryMovement.create({
      data: { productId: ctx.id, type: "IN", quantity: initialQuantity, quantityAfter: initialQuantity, referenceType: "SEED", note: "Opening stock (seed data)", createdById: superAdmin.id, createdAt: initialAt },
    });
  }

  const specsChronological = orderSpecs.map((spec, idx) => ({ spec, idx })).sort((a, b) => a.spec.placedAt.getTime() - b.spec.placedAt.getTime());
  for (const { spec, idx } of specsChronological) {
    const customer = customers[spec.customerIndex]!;
    if (DEDUCTING_STATUSES.includes(spec.status)) {
      for (const item of spec.items) {
        const ctx = productBySlug.get(item.slug)!;
        const after = (runningQuantity.get(item.slug) ?? 0) - item.quantity;
        if (after < 0) throw new Error(`Seed stock underflow for ${item.slug}`);
        runningQuantity.set(item.slug, after);
        await prisma.inventoryMovement.create({
          data: { productId: ctx.id, type: "SALE", quantity: item.quantity, quantityAfter: after, referenceType: "ORDER", referenceId: orderIdBySpecIndex[idx]!, note: `Sale for order ${String(idx + 1).padStart(3, "0")}`, createdById: customer.user.id, createdAt: addMinutes(spec.placedAt, 5) },
        });
      }
    } else if (spec.status === "PENDING_PAYMENT") {
      for (const item of spec.items) {
        const ctx = productBySlug.get(item.slug)!;
        const after = runningQuantity.get(item.slug) ?? 0;
        await prisma.inventoryMovement.create({
          data: { productId: ctx.id, type: "RESERVATION", quantity: item.quantity, quantityAfter: after, referenceType: "ORDER", referenceId: orderIdBySpecIndex[idx]!, note: "Reserved, awaiting payment", createdById: customer.user.id, createdAt: spec.placedAt },
        });
      }
    }
  }

  // --- Reviews ----------------------------------------------------------------
  const reviewCursor = new Map<string, number>();
  let reviewSeq = 0;
  for (const item of completedItems.sort((a, b) => a.completedAt.getTime() - b.completedAt.getTime())) {
    const pool = REVIEW_POOL[item.productSlug];
    if (!pool) continue;
    const cursor = reviewCursor.get(item.productSlug) ?? 0;
    if (cursor >= pool.length) continue;
    const entry = pool[cursor]!;
    reviewCursor.set(item.productSlug, cursor + 1);
    const pending = reviewSeq % 6 === 5;
    const createdAt = addMinutes(item.completedAt, 90 + (reviewSeq % 4) * 45);
    await prisma.review.create({
      data: {
        productId: item.productId, userId: item.userId, orderItemId: item.orderItemId, orderId: item.orderId,
        rating: entry.rating, title: entry.title, comment: entry.comment,
        status: pending ? "PENDING" : "APPROVED", isVerifiedPurchase: true,
        moderatedById: pending ? null : superAdmin.id, moderatedAt: pending ? null : addMinutes(createdAt, 120),
        createdAt, updatedAt: createdAt,
      },
    });
    reviewSeq += 1;
  }

  // --- Notifications -----------------------------------------------------------
  const notificationRows: Prisma.NotificationCreateManyInput[] = [];
  const lowStockProducts: { slug: string; message: string }[] = [
    { slug: "lg-ultragear-24-180hz", message: "LG UltraGear 24\" 180Hz has 3 available units left (minimum 5)." },
    { slug: "anker-737-power-bank-24000mah", message: "Anker 737 Power Bank 24.000mAh has 2 available units left (minimum 5)." },
    { slug: "sony-playstation-5-slim-digital", message: "Sony PlayStation 5 Slim Digital has 4 available units left (minimum 5)." },
  ];
  for (const low of lowStockProducts) {
    const productId = productBySlug.get(low.slug)!.id;
    for (const staff of [superAdmin, admin, warehouse]) {
      notificationRows.push({ userId: staff.id, type: "INVENTORY", title: "Low stock alert", message: low.message, link: `/admin/inventory/${productId}`, createdAt: addMinutes(now, -90) });
    }
  }
  const paidSpecIndex = orderSpecs.findIndex((s) => s.status === "PAID");
  const pendingSpecIndex = orderSpecs.findIndex((s) => s.status === "PENDING_PAYMENT");
  const deliveredSpecIndex = orderSpecs.findIndex((s) => s.status === "DELIVERED");
  const shippedSpecIndex = orderSpecs.findIndex((s) => s.status === "SHIPPED");
  for (const staff of [superAdmin, admin]) {
    notificationRows.push({ userId: staff.id, type: "ORDER", title: "New paid order", message: `Order ${orderSpecs[paidSpecIndex] ? `#${paidSpecIndex + 1}` : ""} is paid and ready for processing.`, link: `/admin/orders/${orderIdBySpecIndex[paidSpecIndex]}`, createdAt: addMinutes(now, -350) });
  }
  if (deliveredSpecIndex >= 0) {
    notificationRows.push({ userId: customers[0]!.user.id, type: "SHIPMENT", title: "Order delivered", message: "Your iPhone 15 order was delivered. Open the order to confirm receipt and leave a review.", link: `/account/orders/${orderIdBySpecIndex[deliveredSpecIndex]}`, createdAt: addMinutes(now, -50 * 60) });
  }
  if (pendingSpecIndex >= 0) {
    notificationRows.push({ userId: customers[1]!.user.id, type: "PAYMENT", title: "Order waiting for payment", message: "Complete payment for your PlayStation 5 Slim order before the deadline.", link: `/account/orders/${orderIdBySpecIndex[pendingSpecIndex]}`, createdAt: addMinutes(now, -12) });
  }
  if (shippedSpecIndex >= 0) {
    notificationRows.push({ userId: customers[1]!.user.id, type: "SHIPMENT", title: "Order shipped", message: "Your ROG Strix G16 order has left our warehouse.", link: `/account/orders/${orderIdBySpecIndex[shippedSpecIndex]}`, createdAt: addMinutes(now, -24 * 60) });
  }
  await prisma.notification.createMany({ data: notificationRows });

  // --- Newsletter, audit, art ---------------------------------------------------
  await prisma.newsletterSubscriber.createMany({
    data: ["budi@example.com", "siti@example.com", "newsletter.reader@example.com", "tech.deals@example.com"].map((email) => ({ email })),
    skipDuplicates: true,
  });
  await prisma.auditLog.create({
    data: { actorId: superAdmin.id, actorEmail: superAdmin.email, action: "SEED_DATABASE", entityType: "System", summary: `Seeded ${orderSpecs.length} orders, ${PRODUCTS.length} products, ${customers.length} customers`, ipAddress: null, userAgent: null },
  });

  const artCount = writeCatalogArt(PRODUCTS.map((p) => ({ slug: p.slug, categorySlug: p.categorySlug })), CATEGORIES.map((c) => ({ slug: c.slug, name: c.name })));

  console.info(`Seed finished in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
  console.info(`  Catalog: ${PRODUCTS.length} products, ${CATEGORIES.length} categories, ${BRANDS.length} brands, ${artCount} sample SVG illustrations`);
  console.info(`  Orders: ${orderSpecs.length} (${completedItems.length} completed items), reviews: ${reviewSeq}`);
  console.info("  Staff accounts (all require TOTP, see README for codes):");
  for (const staff of staffUsers) console.info(`    ${staff.email} / ${STAFF_PASSWORD}`);
  console.info(`  Customer accounts: budi@example.com, siti@example.com, andi@example.com, dewi@example.com, rizky@example.com / ${CUSTOMER_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
