import type { Metadata } from "next";
import Link from "next/link";
import { Star } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { REVIEW_STATUSES, type ReviewStatus } from "@/lib/types";
import { buildQuery, formatDateTime, parsePage } from "@/lib/utils";
import { moderateReviewAction } from "@/app/actions/admin/reviews";
import { ActionForm } from "@/components/ui/action-form";
import { Badge, ReviewStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, EmptyState, PageHeader } from "@/components/ui/card";
import { Field, Select, Textarea } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reviews" };

const PER_PAGE = 10;

export default async function AdminReviewsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage(PERMISSIONS.REVIEWS_MODERATE);
  const sp = await searchParams;
  const raw = Array.isArray(sp.status) ? sp.status[0] : sp.status;
  const status: ReviewStatus | "ALL" = raw === "ALL" || REVIEW_STATUSES.includes(raw as ReviewStatus) ? (raw as ReviewStatus | "ALL") : "PENDING";
  const page = parsePage(sp.page);

  const where = status === "ALL" ? {} : { status: status as ReviewStatus };
  const [total, reviews, grouped] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      include: {
        product: { select: { name: true, slug: true } },
        user: { select: { name: true, email: true } },
        moderator: { select: { name: true } },
      },
    }),
    prisma.review.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const counts = new Map(grouped.map((g) => [g.status, g._count._all]));
  const allCount = grouped.reduce((sum, g) => sum + g._count._all, 0);
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  const tabs: { value: ReviewStatus | "ALL"; label: string; count: number }[] = [
    { value: "PENDING", label: "Pending", count: counts.get("PENDING") ?? 0 },
    { value: "APPROVED", label: "Approved", count: counts.get("APPROVED") ?? 0 },
    { value: "HIDDEN", label: "Hidden", count: counts.get("HIDDEN") ?? 0 },
    { value: "ALL", label: "All", count: allCount },
  ];

  return (
    <div>
      <PageHeader title="Reviews" description="Approve reviews before they appear on product pages. You can also hide or reply to published reviews." />

      <div className="mb-5 flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <Link
            key={tab.value}
            href={`/admin/reviews${buildQuery({ status: tab.value })}`}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${status === tab.value ? "border-brand-500 bg-brand-50 text-brand-700" : "border-line bg-white text-muted hover:text-navy-900"}`}
          >
            {tab.label} <span className="tabular-nums">{tab.count}</span>
          </Link>
        ))}
      </div>

      {reviews.length === 0 ? (
        <EmptyState
          icon={<Star className="size-8" aria-hidden />}
          title={status === "PENDING" ? "No reviews waiting for moderation" : "No reviews in this view"}
          description="Reviews appear here after customers rate items from delivered orders."
        />
      ) : (
        <ul className="space-y-4">
          {reviews.map((review) => (
            <li key={review.id}>
              <Card>
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-0.5" aria-label={`${review.rating} out of 5 stars`}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star key={n} className={`size-4 ${n <= review.rating ? "fill-warning text-warning" : "text-line"}`} aria-hidden />
                          ))}
                        </span>
                        <span className="text-sm font-semibold text-navy-900">{review.rating}/5</span>
                        <ReviewStatusBadge status={review.status} />
                        {review.isVerifiedPurchase && <Badge tone="success">Verified purchase</Badge>}
                      </div>
                      <p className="mt-2 text-sm font-semibold text-navy-900">{review.title || "No title"}</p>
                      <p className="mt-1 whitespace-pre-line text-sm text-ink/90">{review.comment}</p>
                      <p className="mt-2 text-xs text-muted">
                        {review.user.name} ({review.user.email}) on{" "}
                        <Link href={`/products/${review.product.slug}`} target="_blank" className="font-medium text-brand-600 hover:underline">
                          {review.product.name}
                        </Link>{" "}
                        · {formatDateTime(review.createdAt)}
                        {review.moderator ? ` · last moderated by ${review.moderator.name}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-control border border-line bg-surface/50 p-4">
                    <ActionForm action={moderateReviewAction} submitLabel="Save moderation" pendingText="Saving..." buttonSize="sm" successText="Review updated.">
                      <input type="hidden" name="reviewId" value={review.id} />
                      <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
                        <Field label="Visibility" htmlFor={`status-${review.id}`}>
                          <Select id={`status-${review.id}`} name="status" defaultValue={review.status}>
                            <option value="APPROVED">Approved (public)</option>
                            <option value="PENDING">Pending</option>
                            <option value="HIDDEN">Hidden</option>
                          </Select>
                        </Field>
                        <Field label="Public reply from Voltora (optional)" htmlFor={`reply-${review.id}`}>
                          <Textarea id={`reply-${review.id}`} name="adminReply" rows={2} maxLength={500} defaultValue={review.adminReply ?? ""} placeholder="Thanks for the detailed feedback..." />
                        </Field>
                      </div>
                    </ActionForm>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Pagination
        page={Math.min(page, totalPages)}
        totalPages={totalPages}
        buildHref={(p) => `/admin/reviews${buildQuery({ status, page: p > 1 ? String(p) : undefined })}`}
        className="mt-6"
      />
      <div className="mt-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/admin">Back to dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
