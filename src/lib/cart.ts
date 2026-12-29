import "server-only";
import { cookies } from "next/headers";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { getSessionUser } from "./auth";
import { effectivePrice, evaluateCoupon, type CouponLike } from "./pricing";
import { DomainError } from "./action-utils";
import type { ProductStatus } from "./types";

export const CART_COOKIE = "voltora_cart";
const CART_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;
const MAX_LINE_QTY = 20;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const cartInclude = {
  items: {
    orderBy: { createdAt: "asc" as const },
    include: {
      product: {
        include: {
          images: { orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }], take: 1 },
          inventory: true,
        },
      },
    },
  },
} satisfies Prisma.CartInclude;

type CartWithItems = Prisma.CartGetPayload<{ include: typeof cartInclude }>;

export interface CartLine {
  id: string;
  productId: string;
  slug: string;
  name: string;
  brandName?: string;
  imageUrl: string | null;
  price: number;
  discountPrice: number | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  available: number;
  purchasable: boolean;
  status: ProductStatus;
  issue: string | null;
}

export interface CartSummary {
  cartId: string | null;
  items: CartLine[];
  subtotal: number;
  couponCode: string | null;
  couponDiscount: number;
  couponError: string | null;
  totalItems: number;
  hasIssues: boolean;
}

export function emptyCartSummary(): CartSummary {
  return {
    cartId: null,
    items: [],
    subtotal: 0,
    couponCode: null,
    couponDiscount: 0,
    couponError: null,
    totalItems: 0,
    hasIssues: false,
  };
}

export async function buildCartSummary(cart: CartWithItems | null, userId: string | null): Promise<CartSummary> {
  if (!cart) return emptyCartSummary();

  const lines: CartLine[] = cart.items.map((item) => {
    const product = item.product;
    const unitPrice = effectivePrice(product.price, product.discountPrice);
    const available = product.inventory ? Math.max(0, product.inventory.quantity - product.inventory.reserved) : 0;
    const active = product.status === "ACTIVE" && !product.deletedAt;
    let issue: string | null = null;
    if (!active) issue = "No longer available";
    else if (available <= 0) issue = "Out of stock";
    else if (item.quantity > available) issue = `Only ${available} left in stock`;
    const purchasable = issue === null;
    return {
      id: item.id,
      productId: product.id,
      slug: product.slug,
      name: product.name,
      imageUrl: product.images[0]?.url ?? null,
      price: product.price,
      discountPrice: product.discountPrice,
      unitPrice,
      quantity: item.quantity,
      lineTotal: unitPrice * item.quantity,
      available,
      purchasable,
      status: product.status,
      issue,
    };
  });

  const subtotal = lines.filter((l) => l.purchasable).reduce((sum, l) => sum + l.lineTotal, 0);
  let couponDiscount = 0;
  let couponError: string | null = null;
  const couponCode = cart.couponCode ? cart.couponCode.toUpperCase() : null;
  if (couponCode) {
    const coupon = await prisma.coupon.findUnique({ where: { code: couponCode } });
    if (!coupon) {
      couponError = "Coupon code is not valid";
    } else {
      const userUsageCount = userId
        ? await prisma.couponUsage.count({ where: { couponId: coupon.id, userId } })
        : 0;
      const result = evaluateCoupon(coupon as CouponLike, { subtotal, userUsageCount });
      if (result.ok) couponDiscount = result.discount;
      else couponError = result.reason;
    }
  }

  return {
    cartId: cart.id,
    items: lines,
    subtotal,
    couponCode,
    couponDiscount,
    couponError,
    totalItems: lines.reduce((sum, l) => sum + l.quantity, 0),
    hasIssues: lines.some((l) => !l.purchasable),
  };
}

async function readCartForCurrentContext(): Promise<{ cart: CartWithItems | null; userId: string | null }> {
  const user = await getSessionUser();
  if (user) {
    const cart = await prisma.cart.findFirst({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      include: cartInclude,
    });
    return { cart, userId: user.id };
  }
  const cookieStore = await cookies();
  const cartId = cookieStore.get(CART_COOKIE)?.value;
  if (!cartId || !UUID_RE.test(cartId)) return { cart: null, userId: null };
  const cart = await prisma.cart.findUnique({ where: { id: cartId }, include: cartInclude });
  // A cookie that points at a signed-in user's cart is ignored for guests.
  if (!cart || cart.userId) return { cart: null, userId: null };
  return { cart, userId: null };
}

/** Read-only cart view for pages (never sets cookies). */
export async function getCurrentCart(): Promise<CartSummary> {
  const { cart, userId } = await readCartForCurrentContext();
  return buildCartSummary(cart, userId);
}

export async function getCartItemCount(): Promise<number> {
  const user = await getSessionUser();
  if (user) {
    const cart = await prisma.cart.findFirst({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      select: { items: { select: { quantity: true } } },
    });
    return cart?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;
  }
  const cartId = (await cookies()).get(CART_COOKIE)?.value;
  if (!cartId || !UUID_RE.test(cartId)) return 0;
  const cart = await prisma.cart.findUnique({
    where: { id: cartId },
    select: { userId: true, items: { select: { quantity: true } } },
  });
  if (!cart || cart.userId) return 0;
  return cart.items.reduce((sum, i) => sum + i.quantity, 0);
}

async function setCartCookie(cartId: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(CART_COOKIE, cartId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: CART_COOKIE_MAX_AGE,
  });
}

/** Mutation entry point: returns the cart id for the current user or guest, creating one if needed. */
export async function ensureCartId(): Promise<{ cartId: string; userId: string | null }> {
  const user = await getSessionUser();
  if (user) {
    const existing = await prisma.cart.findFirst({ where: { userId: user.id }, orderBy: { updatedAt: "desc" }, select: { id: true } });
    if (existing) return { cartId: existing.id, userId: user.id };
    const created = await prisma.cart.create({ data: { userId: user.id }, select: { id: true } });
    return { cartId: created.id, userId: user.id };
  }
  const cookieStore = await cookies();
  const existingId = cookieStore.get(CART_COOKIE)?.value;
  if (existingId && UUID_RE.test(existingId)) {
    const existing = await prisma.cart.findUnique({ where: { id: existingId }, select: { id: true, userId: true } });
    if (existing && !existing.userId) return { cartId: existing.id, userId: null };
  }
  const created = await prisma.cart.create({ data: {}, select: { id: true } });
  await setCartCookie(created.id);
  return { cartId: created.id, userId: null };
}

export async function addItemToCart(productId: string, quantity: number): Promise<{ quantity: number }> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_LINE_QTY) {
    throw new DomainError(`Quantity must be between 1 and ${MAX_LINE_QTY}`);
  }
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true, status: true, deletedAt: true, name: true, inventory: { select: { quantity: true, reserved: true } } },
  });
  if (!product || product.status !== "ACTIVE" || product.deletedAt) {
    throw new DomainError("This product is not available");
  }
  const available = product.inventory ? Math.max(0, product.inventory.quantity - product.inventory.reserved) : 0;
  if (available <= 0) throw new DomainError("This product is out of stock");

  const { cartId } = await ensureCartId();
  const existing = await prisma.cartItem.findUnique({ where: { cartId_productId: { cartId, productId } } });
  const nextQuantity = (existing?.quantity ?? 0) + quantity;
  if (nextQuantity > available) {
    throw new DomainError(`Only ${available} unit${available === 1 ? "" : "s"} available`);
  }
  if (nextQuantity > MAX_LINE_QTY) throw new DomainError(`You can order at most ${MAX_LINE_QTY} units per item`);

  await prisma.$transaction([
    prisma.cartItem.upsert({
      where: { cartId_productId: { cartId, productId } },
      create: { cartId, productId, quantity: nextQuantity },
      update: { quantity: nextQuantity },
    }),
    prisma.cart.update({ where: { id: cartId }, data: { updatedAt: new Date() } }),
  ]);
  return { quantity: nextQuantity };
}

export async function updateCartItem(itemId: string, quantity: number): Promise<void> {
  const { cartId } = await ensureCartId();
  const item = await prisma.cartItem.findFirst({
    where: { id: itemId, cartId },
    include: { product: { select: { status: true, deletedAt: true, inventory: { select: { quantity: true, reserved: true } } } } },
  });
  if (!item) throw new DomainError("Cart item not found");
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_LINE_QTY) {
    throw new DomainError(`Quantity must be between 1 and ${MAX_LINE_QTY}`);
  }
  if (quantity === 0) {
    await prisma.cartItem.delete({ where: { id: item.id } });
    return;
  }
  const available = item.product.inventory ? Math.max(0, item.product.inventory.quantity - item.product.inventory.reserved) : 0;
  if (item.product.status !== "ACTIVE" || item.product.deletedAt) throw new DomainError("This product is not available");
  if (quantity > available) throw new DomainError(`Only ${available} unit${available === 1 ? "" : "s"} available`);
  await prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
}

export async function removeCartItem(itemId: string): Promise<void> {
  const { cartId } = await ensureCartId();
  await prisma.cartItem.deleteMany({ where: { id: itemId, cartId } });
}

export async function applyCouponToCart(rawCode: string): Promise<{ code: string; discount: number }> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) throw new DomainError("Coupon code is not valid");
  const { cartId, userId } = await ensureCartId();
  const cart = await prisma.cart.findUnique({ where: { id: cartId }, include: cartInclude });
  if (!cart || cart.items.length === 0) throw new DomainError("Your cart is empty");
  const coupon = await prisma.coupon.findUnique({ where: { code } });
  if (!coupon) throw new DomainError("Coupon code is not valid");
  const priced = await buildCartSummary(cart, userId);
  const userUsageCount = userId ? await prisma.couponUsage.count({ where: { couponId: coupon.id, userId } }) : 0;
  const result = evaluateCoupon(coupon as CouponLike, { subtotal: priced.subtotal, userUsageCount });
  if (!result.ok) throw new DomainError(result.reason);
  await prisma.cart.update({ where: { id: cartId }, data: { couponCode: code } });
  return { code, discount: result.discount };
}

export async function removeCouponFromCart(): Promise<void> {
  const { cartId } = await ensureCartId();
  await prisma.cart.update({ where: { id: cartId }, data: { couponCode: null } });
}

/** Moves a guest cart into the signed-in user's cart. Called after login and registration. */
export async function mergeGuestCart(userId: string): Promise<void> {
  const cookieStore = await cookies();
  const guestId = cookieStore.get(CART_COOKIE)?.value;
  if (!guestId || !UUID_RE.test(guestId)) return;

  const guest = await prisma.cart.findUnique({ where: { id: guestId }, include: { items: true } });
  if (!guest || guest.userId) {
    cookieStore.delete(CART_COOKIE);
    return;
  }
  const userCart = await prisma.cart.findFirst({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    include: { items: true },
  });

  if (!userCart) {
    await prisma.cart.update({ where: { id: guest.id }, data: { userId } });
    cookieStore.delete(CART_COOKIE);
    return;
  }
  if (guest.items.length > 0) {
    await prisma.$transaction(async (tx) => {
      for (const item of guest.items) {
        const existing = userCart.items.find((i) => i.productId === item.productId);
        if (existing) {
          await tx.cartItem.update({
            where: { id: existing.id },
            data: { quantity: Math.min(MAX_LINE_QTY, existing.quantity + item.quantity) },
          });
        } else {
          await tx.cartItem.create({
            data: { cartId: userCart.id, productId: item.productId, quantity: Math.min(MAX_LINE_QTY, item.quantity) },
          });
        }
      }
      if (!userCart.couponCode && guest.couponCode) {
        await tx.cart.update({ where: { id: userCart.id }, data: { couponCode: guest.couponCode } });
      }
      await tx.cart.delete({ where: { id: guest.id } });
    });
  } else {
    await prisma.cart.delete({ where: { id: guest.id } });
  }
  cookieStore.delete(CART_COOKIE);
}

export function clearCartCookie(): void {
  // Cookie deletion is async in Next 15; callers await cookies() themselves when needed.
  void cookies().then((store) => store.delete(CART_COOKIE));
}
