"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getRequestMeta } from "@/lib/security";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { formString, toFailure, DomainError } from "@/lib/action-utils";
import type { ActionResult } from "@/lib/types";

const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address");

export async function subscribeNewsletterAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const meta = await getRequestMeta();
    const limit = rateLimit(`newsletter:${meta.ip ?? "unknown"}`, RATE_LIMITS.NEWSLETTER.limit, RATE_LIMITS.NEWSLETTER.windowMs);
    if (!limit.success) throw new DomainError("Too many requests. Please try again later.");
    const email = emailSchema.parse(formString(formData, "email"));
    await prisma.newsletterSubscriber.upsert({
      where: { email },
      create: { email },
      update: {},
    });
    revalidatePath("/admin/customers");
    return { ok: true, message: "You're on the list. Look out for occasional product updates and offers." };
  } catch (error) {
    return toFailure(error);
  }
}
