// src/features/discovery/kitchen-reviews-section.tsx
// Public kitchen reviews section showing AggregateRating summary, reliability score, tags, and chef replies.
"use client";

import { MessageSquareReply, ShieldCheck, Star } from "lucide-react";
import { useState, useTransition } from "react";

import { Badge, Button, Card, Textarea } from "@/components/ui";
import { useOptionalDiscoveryPersonalization } from "@/features/discovery/discovery-personalization-context";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { replyKitchenReviewAction } from "@/server/actions/reviews-favorites.actions";

import type { PublicKitchenReviewView } from "@/lib/domain/growth.types";

export interface KitchenReviewsSectionProps {
  readonly avgRating: number;
  readonly reviewCount: number;
  readonly reliabilityScore?: number | null | undefined;
  readonly reviews: readonly PublicKitchenReviewView[];
  readonly canChefReply?: boolean | undefined;
}

/** Renders verified buyer ratings, reliability score badge, customer tags, and optional chef single-reply UI. */
export function KitchenReviewsSection({
  avgRating,
  reviewCount,
  reliabilityScore = null,
  reviews: initialReviews,
  canChefReply = false,
}: KitchenReviewsSectionProps) {
  const personalization = useOptionalDiscoveryPersonalization();
  const effectiveCanChefReply = canChefReply || Boolean(personalization?.canChefReply);
  const [reviews, setReviews] = useState(initialReviews);
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSaveReply(reviewId: string) {
    const trimmed = replyDraft.trim();
    if (trimmed.length < 2) {
      setFeedback("Enter at least 2 characters for your reply.");
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await replyKitchenReviewAction({ reviewId, reply: trimmed });
      if (!res.ok) {
        setFeedback(res.error.message);
        return;
      }
      setReviews((prev) =>
        prev.map((item) =>
          item.id === reviewId
            ? { ...item, chefReply: res.data.chef_reply, chefRepliedAt: res.data.chef_replied_at }
            : item
        )
      );
      setReplyOpenId(null);
      setReplyDraft("");
    });
  }

  return (
    <section
      aria-labelledby="kitchen-reviews-heading"
      className="border-border-subtle space-y-4 border-t pt-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h2 id="kitchen-reviews-heading" className="text-text-primary text-lg font-bold">
            Verified Customer Reviews
          </h2>
          <p className="text-text-secondary text-xs sm:text-sm">
            Only verified delivered &amp; completed orders can leave a rating.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {reviewCount > 0 && avgRating > 0 ? (
            <Badge
              variant="accent"
              className="tabular-nums-currency gap-1 px-2.5 py-1 text-xs font-semibold"
            >
              <Star aria-hidden="true" className="fill-primary text-primary size-3.5" />
              <span>
                {avgRating.toFixed(1)} ({reviewCount})
              </span>
            </Badge>
          ) : null}
          {reliabilityScore !== null && reliabilityScore >= 80 ? (
            <Badge
              variant="success"
              className="tabular-nums-currency gap-1 px-2.5 py-1 text-xs font-semibold"
            >
              <ShieldCheck aria-hidden="true" className="size-3.5" />
              <span>{Math.round(reliabilityScore)}% Reliable</span>
            </Badge>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <div
          role="alert"
          className="border-error/30 bg-error-bg text-error rounded-[var(--radius-sm)] border px-3 py-2 text-xs font-medium"
        >
          {feedback}
        </div>
      ) : null}

      {reviews.length === 0 ? (
        <Card className="p-4">
          <p className="text-text-secondary text-sm">
            No written customer reviews yet. Order a meal to share the first verified rating!
          </p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {reviews.map((review) => (
            <li key={review.id}>
              <Card className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-text-primary text-sm font-semibold">
                      {review.reviewerName}
                    </span>
                    <span className="bg-surface-muted text-text-primary tabular-nums-currency inline-flex items-center gap-1 rounded-[var(--badge-radius)] px-2 py-0.5 text-xs font-semibold">
                      <Star aria-hidden="true" className="fill-primary text-primary size-3" />
                      <span>{review.rating.toFixed(1)}</span>
                    </span>
                  </div>
                  <time dateTime={review.createdAt} className="text-text-secondary text-xs">
                    {formatIstDateTime(review.createdAt)}
                  </time>
                </div>

                {review.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {review.tags.map((tag) => (
                      <Badge key={tag} variant="neutral" className="text-[11px]">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                ) : null}

                {review.comment ? (
                  <p className="text-text-primary text-sm leading-relaxed">{review.comment}</p>
                ) : null}

                {review.chefReply ? (
                  <div className="bg-surface-muted border-border-subtle rounded-[var(--radius-sm)] border p-3 text-xs">
                    <p className="text-text-secondary mb-0.5 font-semibold">Home Chef Reply</p>
                    <p className="text-text-primary">{review.chefReply}</p>
                  </div>
                ) : effectiveCanChefReply ? (
                  replyOpenId === review.id ? (
                    <div className="space-y-2 pt-1">
                      <Textarea
                        aria-label="Chef public reply"
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder="Write a warm public thank-you or clarification (posted once)..."
                        rows={2}
                        maxLength={400}
                      />
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="md"
                          disabled={isPending}
                          onClick={() => handleSaveReply(review.id)}
                          className="min-h-[var(--control-hit-size)]"
                        >
                          Post Reply
                        </Button>
                        <Button
                          type="button"
                          size="md"
                          variant="ghost"
                          onClick={() => {
                            setReplyOpenId(null);
                            setReplyDraft("");
                          }}
                          className="min-h-[var(--control-hit-size)]"
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      onClick={() => setReplyOpenId(review.id)}
                      className="min-h-[var(--control-hit-size)] gap-1.5 text-xs"
                    >
                      <MessageSquareReply aria-hidden="true" className="size-3.5" />
                      <span>Reply to review</span>
                    </Button>
                  )
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
