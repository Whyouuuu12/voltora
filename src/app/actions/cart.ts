"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { addItemToCart, applyCouponToCart, removeCartItem, removeCouponFromCart, updateCartItem } from "@/lib/cart";
import { formString, toFailure } from "@/lib/action-utils";
import type { ActionResult } from "@/lib/types";

const idSchema = z.string().uuid("Invalid product reference");

function revalidateCartPaths() {
  revalidatePath("/cart");
  revalidatePath("/checkout");
  revalidatePath("/", "layout");
}

export async function addToCartAction(productId: string, quantity: number): Promise<ActionResult> {
  try {
    const id = idSchema.parse(productId);
    const qty = z.number().int().min(1).max(20).parse(quantity);
    const result = await addItemToCart(id, qty);
    revalidateCartPaths();
    return { ok: true, message: `Added to cart (${result.quantity} in cart)` };
  } catch (error) {
    return toFailure(error);
  }
}

export async function updateCartItemAction(itemId: string, quantity: number): Promise<ActionResult> {
  try {
    const id = idSchema.parse(itemId);
    const qty = z.number().int().min(0).max(20).parse(quantity);
    await updateCartItem(id, qty);
    revalidateCartPaths();
    return { ok: true };
  } catch (error) {
    return toFailure(error);
  }
}

export async function removeCartItemAction(itemId: string): Promise<ActionResult> {
  try {
    await removeCartItem(idSchema.parse(itemId));
    revalidateCartPaths();
    return { ok: true, message: "Item removed" };
  } catch (error) {
    return toFailure(error);
  }
}

export async function applyCouponAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const code = formString(formData, "code");
    const result = await applyCouponToCart(code);
    revalidateCartPaths();
    return { ok: true, message: `Coupon ${result.code} applied. You save Rp ${result.discount.toLocaleString("id-ID")}.` };
  } catch (error) {
    return toFailure(error);
  }
}

export async function removeCouponAction(): Promise<ActionResult> {
  try {
    await removeCouponFromCart();
    revalidateCartPaths();
    return { ok: true, message: "Coupon removed" };
  } catch (error) {
    return toFailure(error);
  }
}
