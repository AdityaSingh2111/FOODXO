// src/features/orders/order-review-card.tsx
// Verified-buyer post-delivery 1-5 star rating, tag chips, and review display card for /orders/[id].
"use client";

import { CheckCircle2, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { KITCHEN_REVIEW_TAGS } from "@/lib/validation/growth.schema";
import { submitOrderReviewAction } from "@/server/actions/reviews-favorites.actions";

export interface SubmittedOrderReviewView {
  readonly id: string;
  readonly rating: number;
  readonly tags: readonly string[];
  readonly comment: string | null;
  readonly chefReply: string | null;
}

export interface OrderReviewCardProps {
  readonly orderId: string;
  readonly kitchenName: string;
  readonly initialReview: SubmittedOrderReviewView | null;
}

/** Interactive rating composer (or verified submitted receipt) displayed after order delivery. */
export function OrderReviewCard({ orderId, kitchenName, initialReview }: OrderReviewCardProps) {
  const router = useRouter();
  const [submitted, setSubmitted] = useState<SubmittedOrderReviewView | null>(initialReview);
  const [rating, setRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggleTag(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag)
        ? prev.filter((item) => item !== tag)
        : prev.length < 5
          ? [...prev, tag]
          : prev
    );
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    startTransition(async () => {
      const res = await submitOrderReviewAction({
        orderId,
        rating,
        tags: selectedTags,
        ...(comment.trim().length > 0 ? { comment: comment.trim() } : {}),
      });
      if (!res.ok) {
        setErrorMessage(res.error.message);
        return;
      }
      setSubmitted({
        id: res.data.id,
        rating: res.data.rating,
        tags: res.data.tags,
        comment: res.data.comment,
        chefReply: res.data.chef_reply,
      });
      router.refresh();
    });
  }

  if (submitted) {
    return (
      <Card data-testid="order-review-submitted">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-1.5 text-base">
              <CheckCircle2 aria-hidden="true" className="text-success size-4" />
              <span>Your verified review for {kitchenName}</span>
            </CardTitle>
            <Badge variant="accent" className="tabular-nums-currency gap-1">
              <Star aria-hidden="true" className="fill-primary text-primary size-3" />
              <span>{submitted.rating}/5</span>
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {submitted.tags.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {submitted.tags.map((tag) => (
                <Badge key={tag} variant="neutral" className="text-xs">
                  {tag}
                </Badge>
              ))}
            </div>
          ) : null}
          {submitted.comment ? <p className="text-text-primary">{submitted.comment}</p> : null}
          {submitted.chefReply ? (
            <div className="bg-surface-muted border-border-subtle rounded-[var(--radius-sm)] border p-3 text-xs">
              <p className="text-text-secondary mb-0.5 font-semibold">Chef Reply</p>
              <p className="text-text-primary">{submitted.chefReply}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="order-review-composer">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Rate your meal from {kitchenName}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-3">
          {errorMessage ? (
            <div
              role="alert"
              className="border-error/30 bg-error-bg text-error rounded-[var(--radius-sm)] border px-3 py-2 text-xs font-medium"
            >
              {errorMessage}
            </div>
          ) : null}

          <fieldset className="space-y-1.5">
            <legend className="text-text-secondary text-xs font-semibold">
              Overall Star Rating
            </legend>
            <div role="radiogroup" aria-label="Star rating" className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  role="radio"
                  aria-checked={rating === star}
                  aria-label={`${String(star)} star${star === 1 ? "" : "s"}`}
                  onClick={() => setRating(star)}
                  className={cn(
                    "focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-[var(--control-hit-size)] items-center justify-center rounded-[var(--radius-sm)] border px-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                    star <= rating
                      ? "border-primary bg-primary-subtle text-primary"
                      : "border-border-subtle bg-surface text-text-secondary"
                  )}
                >
                  <Star
                    aria-hidden="true"
                    className={cn("size-4", star <= rating ? "fill-primary text-primary" : "")}
                  />
                </button>
              ))}
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <p className="text-text-secondary text-xs font-semibold">What stood out? (Optional)</p>
            <div className="flex flex-wrap gap-2">
              {KITCHEN_REVIEW_TAGS.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTag(tag)}
                    className={cn(
                      "focus-visible:outline-focus-ring min-h-[var(--control-hit-size)] rounded-[var(--badge-radius)] border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                      active
                        ? "border-primary bg-primary-subtle text-primary"
                        : "border-border-subtle bg-surface text-text-secondary hover:bg-surface-muted"
                    )}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="review-comment" className="text-text-secondary text-xs font-semibold">
              Short note (Optional)
            </label>
            <Textarea
              id="review-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="How were freshness, spice balance, and packaging?"
              rows={2}
              maxLength={600}
            />
          </div>

          <Button
            type="submit"
            size="md"
            disabled={isPending}
            isLoading={isPending}
            loadingText="Saving review..."
            className="min-h-[var(--control-hit-size)]"
          >
            Submit Verified Review
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
