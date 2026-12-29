"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { DomainError, fieldErrorsFromZod, formString, toFailure } from "@/lib/action-utils";
import { writeAudit } from "@/lib/audit";
import type { ActionResult } from "@/lib/types";

const moderateSchema = z.object({
  reviewId: z.string().uuid(),
  status: z.enum(["PENDING", "APPROVED", "HIDDEN"]),
  adminReply: z.string().trim().max(500).optional(),
});

export async function moderateReviewAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const staff = await authorize(PERMISSIONS.REVIEWS_MODERATE);
    const parsed = moderateSchema.safeParse({
      reviewId: formString(formData, "reviewId"),
      status: formString(formData, "status"),
      adminReply: formString(formData, "adminReply") || undefined,
    });
    if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrorsFromZod(parsed.error) };
    const input = parsed.data;

    const review = await prisma.review.findUnique({
      where: { id: input.reviewId },
      select: { id: true, rating: true, status: true, product: { select: { slug: true, name: true } } },
    });
    if (!review) throw new DomainError("Review not found");

    await prisma.review.update({
      where: { id: review.id },
      data: {
        status: input.status,
        adminReply: input.adminReply ?? null,
        moderatedById: staff.id,
        moderatedAt: new Date(),
      },
    });
    await writeAudit({
      actor: staff,
      action: "REVIEW_MODERATED",
      entityType: "Review",
      entityId: review.id,
      summary: `Review on ${review.product.name} set to ${input.status}${input.status !== review.status ? ` (was ${review.status})` : ""}`,
    });
    revalidatePath("/admin/reviews");
    revalidatePath(`/products/${review.product.slug}`);
    return { ok: true, message: `Review set to ${input.status.toLowerCase()}.` };
  } catch (error) {
    return toFailure(error);
  }
}
