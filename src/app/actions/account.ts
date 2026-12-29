"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { getRequestMeta } from "@/lib/security";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { formString, toFailure, DomainError } from "@/lib/action-utils";
import { writeAudit } from "@/lib/audit";
import { notifyRoles, notifyUser, ADMIN_ROLES, SUPPORT_ROLES } from "@/lib/notifications";
import { releaseReservationTx } from "@/lib/order-service";
import type { ActionResult } from "@/lib/types";

async function customer() {
  const user = await getSessionUser();
  if (!user) throw new DomainError("Please sign in to continue.");
  return user;
}

export async function toggleWishlistAction(productId: string): Promise<ActionResult> {
  try {
    const user = await customer();
    const id = z.string().uuid().parse(productId);
    const product = await prisma.product.findFirst({
      where: { id, status: "ACTIVE", deletedAt: null },
      select: { id: true, slug: true },
    });
    if (!product) throw new DomainError("This product is not available");
    const wishlist = await prisma.wishlist.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
    const existing = await prisma.wishlistItem.findUnique({
      where: { wishlistId_productId: { wishlistId: wishlist.id, productId: id } },
    });
    if (existing) {
      await prisma.wishlistItem.delete({ where: { id: existing.id } });
    } else {
      await prisma.wishlistItem.create({ data: { wishlistId: wishlist.id, productId: id } });
    }
    revalidatePath("/account/wishlist");
    revalidatePath(`/products/${product.slug}`);
    return { ok: true, message: existing ? "Removed from wishlist" : "Saved to wishlist" };
  } catch (error) {
    return toFailure(error);
  }
}

const addressSchema = z.object({
  label: z.string().trim().min(1, "Label is required").max(30),
  recipientName: z.string().trim().min(2, "Recipient name is required").max(80),
  phone: z.string().trim().regex(/^[+0-9][0-9\s-]{7,18}$/, "Enter a valid phone number"),
  line1: z.string().trim().min(5, "Street address is required").max(160),
  line2: z.string().trim().max(160).optional(),
  city: z.string().trim().min(2, "City is required").max(60),
  province: z.string().trim().min(2, "Province is required").max(60),
  postalCode: z.string().trim().regex(/^\d{5}$/, "Postal code must be 5 digits"),
  country: z.string().trim().min(2).max(60).default("Indonesia"),
});

function parseAddress(formData: FormData) {
  return addressSchema.parse({
    label: formString(formData, "label"),
    recipientName: formString(formData, "recipientName"),
    phone: formString(formData, "phone"),
    line1: formString(formData, "line1"),
    line2: formString(formData, "line2") || undefined,
    city: formString(formData, "city"),
    province: formString(formData, "province"),
    postalCode: formString(formData, "postalCode"),
    country: "Indonesia",
  });
}

export async function createAddressAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const user = await customer();
    const data = parseAddress(formData);
    const makeDefault = formString(formData, "isDefault") === "on";
    const count = await prisma.address.count({ where: { userId: user.id, deletedAt: null } });
    if (count >= 10) throw new DomainError("You can save up to 10 addresses. Remove one first.");
    const isDefault = makeDefault || count === 0;
    await prisma.$transaction(async (tx) => {
      if (isDefault) await tx.address.updateMany({ where: { userId: user.id, deletedAt: null }, data: { isDefault: false } });
      await tx.address.create({ data: { ...data, userId: user.id, isDefault } });
    });
    revalidatePath("/account/addresses");
    revalidatePath("/checkout");
    return { ok: true, message: "Address saved" };
  } catch (error) {
    return toFailure(error);
  }
}

export async function updateAddressAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const user = await customer();
    const id = z.string().uuid("Invalid address").parse(formString(formData, "id"));
    const data = parseAddress(formData);
    const existing = await prisma.address.findFirst({ where: { id, userId: user.id, deletedAt: null } });
    if (!existing) throw new DomainError("Address not found");
    const makeDefault = formString(formData, "isDefault") === "on";
    await prisma.$transaction(async (tx) => {
      if (makeDefault) await tx.address.updateMany({ where: { userId: user.id, deletedAt: null }, data: { isDefault: false } });
      await tx.address.update({ where: { id }, data: { ...data, ...(makeDefault ? { isDefault: true } : {}) } });
    });
    revalidatePath("/account/addresses");
    revalidatePath("/checkout");
    return { ok: true, message: "Address updated" };
  } catch (error) {
    return toFailure(error);
  }
}

export async function deleteAddressAction(addressId: string): Promise<ActionResult> {
  try {
    const user = await customer();
    const id = z.string().uuid().parse(addressId);
    const existing = await prisma.address.findFirst({ where: { id, userId: user.id, deletedAt: null } });
    if (!existing) throw new DomainError("Address not found");
    await prisma.$transaction(async (tx) => {
      await tx.address.update({ where: { id }, data: { deletedAt: new Date(), isDefault: false } });
      if (existing.isDefault) {
        const next = await tx.address.findFirst({ where: { userId: user.id, deletedAt: null, id: { not: id } }, orderBy: { createdAt: "asc" } });
        if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    });
    revalidatePath("/account/addresses");
    revalidatePath("/checkout");
    return { ok: true, message: "Address removed" };
  } catch (error) {
    return toFailure(error);
  }
}

export async function setDefaultAddressAction(addressId: string): Promise<ActionResult> {
  try {
    const user = await customer();
    const id = z.string().uuid().parse(addressId);
    const existing = await prisma.address.findFirst({ where: { id, userId: user.id, deletedAt: null } });
    if (!existing) throw new DomainError("Address not found");
    await prisma.$transaction([
      prisma.address.updateMany({ where: { userId: user.id, deletedAt: null }, data: { isDefault: false } }),
      prisma.address.update({ where: { id }, data: { isDefault: true } }),
    ]);
    revalidatePath("/account/addresses");
    revalidatePath("/checkout");
    return { ok: true, message: "Default address updated" };
  } catch (error) {
    return toFailure(error);
  }
}

const profileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[+0-9][0-9\s-]{7,18}$/.test(v), "Enter a valid phone number"),
});

export async function updateProfileAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const user = await customer();
    const data = profileSchema.parse({ name: formString(formData, "name"), phone: formString(formData, "phone") });
    await prisma.user.update({
      where: { id: user.id },
      data: { name: data.name, phone: data.phone || null, profile: { upsert: { create: { fullName: data.name }, update: { fullName: data.name } } } },
    });
    await writeAudit({ actor: user, action: "PROFILE_UPDATED", entityType: "User", entityId: user.id, summary: "Profile details updated" });
    revalidatePath("/", "layout");
    return { ok: true, message: "Profile updated" };
  } catch (error) {
    return toFailure(error);
  }
}

export async function markNotificationReadAction(notificationId: string): Promise<ActionResult> {
  try {
    const user = await customer();
    const id = z.string().uuid().parse(notificationId);
    await prisma.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
    revalidatePath("/account/notifications");
    revalidatePath("/account");
    return { ok: true };
  } catch (error) {
    return toFailure(error);
  }
}

export async function markAllNotificationsReadAction(): Promise<ActionResult> {
  try {
    const user = await customer();
    const result = await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
    revalidatePath("/account/notifications");
    revalidatePath("/account");
    return { ok: true, message: result.count > 0 ? `${result.count} notification(s) marked as read` : "No unread notifications" };
  } catch (error) {
    return toFailure(error);
  }
}

export async function cancelOrderAction(orderId: string): Promise<ActionResult> {
  try {
    const user = await customer();
    const id = z.string().uuid().parse(orderId);
    const outcome = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id, userId: user.id },
        include: { items: true, payment: true },
      });
      if (!order) throw new DomainError("Order not found");
      await tx.$queryRaw`SELECT "id" FROM "orders" WHERE "id" = ${order.id}::uuid FOR UPDATE`;
      if (order.status !== "PENDING_PAYMENT") throw new DomainError("Only orders awaiting payment can be cancelled. Paid orders need a refund request.");
      const now = new Date();
      await releaseReservationTx(tx, order, `Cancelled by customer for ${order.orderNumber}`);
      await tx.order.update({
        where: { id: order.id },
        data: { status: "CANCELLED", cancelledAt: now, cancelReason: "Cancelled by customer", stockReleasedAt: now },
      });
      if (order.payment && order.payment.status === "PENDING") {
        await tx.payment.update({ where: { id: order.payment.id }, data: { status: "EXPIRED" } });
      }
      await notifyUser(tx, user.id, {
        type: "ORDER",
        title: "Order cancelled",
        message: `Order ${order.orderNumber} was cancelled and reserved stock was released.`,
        link: `/account/orders/${order.id}`,
      });
      await notifyRoles(
        ADMIN_ROLES,
        { type: "ORDER", title: "Order cancelled by customer", message: `Order ${order.orderNumber} was cancelled before payment.`, link: `/admin/orders/${order.id}` },
        tx,
      );
      return { orderNumber: order.orderNumber };
    });
    await writeAudit({ actor: user, action: "ORDER_CANCELLED_CUSTOMER", entityType: "Order", entityId: id, summary: `Customer cancelled ${outcome.orderNumber}` });
    revalidatePath(`/account/orders/${id}`);
    revalidatePath("/account/orders");
    return { ok: true, message: "Order cancelled" };
  } catch (error) {
    return toFailure(error);
  }
}

export async function confirmReceiptAction(orderId: string): Promise<ActionResult> {
  try {
    const user = await customer();
    const id = z.string().uuid().parse(orderId);
    const order = await prisma.order.findFirst({ where: { id, userId: user.id }, include: { shipments: true } });
    if (!order) throw new DomainError("Order not found");
    if (order.status !== "SHIPPED") throw new DomainError("Only shipped orders can be marked as received");
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.order.update({ where: { id: order.id }, data: { status: "DELIVERED", deliveredAt: now } });
      for (const shipment of order.shipments) {
        await tx.shipment.update({ where: { id: shipment.id }, data: { status: "DELIVERED", deliveredAt: now } });
        await tx.shipmentEvent.create({ data: { shipmentId: shipment.id, status: "DELIVERED", note: "Delivery confirmed by customer", location: order.shippingCity } });
      }
      await notifyRoles(
        SUPPORT_ROLES,
        { type: "ORDER", title: "Delivery confirmed", message: `Customer confirmed receipt for order ${order.orderNumber}.`, link: `/admin/orders/${order.id}` },
        tx,
      );
    });
    await writeAudit({ actor: user, action: "ORDER_RECEIPT_CONFIRMED", entityType: "Order", entityId: order.id, summary: `Customer confirmed receipt of ${order.orderNumber}` });
    revalidatePath(`/account/orders/${order.id}`);
    return { ok: true, message: "Thanks for confirming. You can now leave a review." };
  } catch (error) {
    return toFailure(error);
  }
}

export async function requestReturnAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const user = await customer();
    const orderId = z.string().uuid("Invalid order").parse(formString(formData, "orderId"));
    const reason = z.string().trim().min(10, "Please describe the reason in at least 10 characters").max(500).parse(formString(formData, "reason"));
    const order = await prisma.order.findFirst({ where: { id: orderId, userId: user.id }, include: { returns: true } });
    if (!order) throw new DomainError("Order not found");
    if (order.status !== "DELIVERED" && order.status !== "COMPLETED") {
      throw new DomainError("Returns can be requested once the order has been delivered");
    }
    const deliveredAt = order.deliveredAt ?? order.completedAt;
    if (deliveredAt && Date.now() - deliveredAt.getTime() > 14 * 24 * 60 * 60 * 1000) {
      throw new DomainError("The 14-day return window for this order has passed");
    }
    if (order.returns.some((r) => r.status === "REQUESTED" || r.status === "APPROVED")) {
      throw new DomainError("A return request is already open for this order");
    }
    const created = await prisma.returnRequest.create({ data: { orderId: order.id, userId: user.id, reason } });
    await writeAudit({ actor: user, action: "RETURN_REQUESTED", entityType: "ReturnRequest", entityId: created.id, summary: `Return requested for ${order.orderNumber}` });
    await notifyRoles(
      SUPPORT_ROLES,
      { type: "ORDER", title: "Return requested", message: `Return requested for order ${order.orderNumber}: ${reason.slice(0, 120)}`, link: `/admin/orders/${order.id}` },
    );
    revalidatePath(`/account/orders/${order.id}`);
    return { ok: true, message: "Return request submitted. Our team will review it and update this order." };
  } catch (error) {
    return toFailure(error);
  }
}

const reviewSchema = z.object({
  orderItemId: z.string().uuid("Invalid order item"),
  rating: z.coerce.number().int().min(1, "Choose a rating from 1 to 5 stars").max(5),
  title: z.string().trim().max(80, "Title must be at most 80 characters").optional(),
  comment: z.string().trim().min(10, "Review must be at least 10 characters").max(1000, "Review must be at most 1000 characters"),
});

export async function createReviewAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const user = await customer();
    const meta = await getRequestMeta();
    const limit = rateLimit(`review:${user.id}`, RATE_LIMITS.REVIEW.limit, RATE_LIMITS.REVIEW.windowMs);
    if (!limit.success) throw new DomainError("You have submitted many reviews recently. Please try again later.");
    const data = reviewSchema.parse({
      orderItemId: formString(formData, "orderItemId"),
      rating: formString(formData, "rating"),
      title: formString(formData, "title") || undefined,
      comment: formString(formData, "comment"),
    });
    const item = await prisma.orderItem.findUnique({
      where: { id: data.orderItemId },
      include: { order: { select: { id: true, userId: true, status: true, orderNumber: true } }, review: { select: { id: true } }, product: { select: { slug: true, name: true } } },
    });
    if (!item || item.order.userId !== user.id) throw new DomainError("Order item not found");
    if (item.order.status !== "DELIVERED" && item.order.status !== "COMPLETED") {
      throw new DomainError("You can review a product after the order has been delivered");
    }
    if (item.review) throw new DomainError("You have already reviewed this item");
    const review = await prisma.review.create({
      data: {
        productId: item.productId,
        userId: user.id,
        orderItemId: item.id,
        orderId: item.orderId,
        rating: data.rating,
        title: data.title || null,
        comment: data.comment,
        status: "PENDING",
        isVerifiedPurchase: true,
      },
    });
    await writeAudit({ actor: user, action: "REVIEW_SUBMITTED", entityType: "Review", entityId: review.id, summary: `Review for ${item.product.name} (${data.rating}/5)` });
    await notifyRoles(SUPPORT_ROLES, {
      type: "REVIEW",
      title: "New review waiting for moderation",
      message: `${user.name} reviewed ${item.product.name} (${data.rating}/5) on order ${item.order.orderNumber}.`,
      link: "/admin/reviews",
    });
    revalidatePath(`/account/orders/${item.orderId}`);
    revalidatePath(`/products/${item.product.slug}`);
    return { ok: true, message: "Review submitted. It will appear after moderation." };
  } catch (error) {
    return toFailure(error);
  }
}
