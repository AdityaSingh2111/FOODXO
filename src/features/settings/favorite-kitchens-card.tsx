// src/features/settings/favorite-kitchens-card.tsx
// Authenticated /settings card for viewing and removing saved favourite home kitchens.
"use client";

import { Heart, Star, Trash2, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge, Button, Card, CardContent, CardHeader, toast } from "@/components/ui";
import { routes } from "@/config/routes";
import { toggleFavoriteKitchenAction } from "@/server/actions/reviews-favorites.actions";

import type { FavoriteKitchenSummary } from "@/lib/domain/engagement.types";

export interface FavoriteKitchensCardProps {
  readonly initialKitchens: readonly FavoriteKitchenSummary[];
}

/**
 * Displays the customer's saved kitchens with quick links to order and 44px remove buttons.
 */
export function FavoriteKitchensCard({ initialKitchens }: FavoriteKitchensCardProps) {
  const [kitchens, setKitchens] = useState<readonly FavoriteKitchenSummary[]>(initialKitchens);
  const [removingId, setRemovingId] = useState<string | null>(null);

  async function handleRemove(kitchen: FavoriteKitchenSummary) {
    if (removingId) return;
    const previous = kitchens;
    setRemovingId(kitchen.id);
    setKitchens((prev) => prev.filter((item) => item.id !== kitchen.id));

    try {
      const res = await toggleFavoriteKitchenAction({ kitchenId: kitchen.id });
      if (!res.ok) {
        setKitchens(previous);
        toast.error(res.error.message);
        return;
      }
      if (res.data.favorited) {
        // Re-sync if an unexpected double-toggle left it saved.
        setKitchens(previous);
        return;
      }
      toast.success(`Removed ${kitchen.displayName} from saved kitchens.`);
    } catch {
      setKitchens(previous);
      toast.error("Could not update saved kitchens right now.");
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <Card data-testid="favorite-kitchens-card">
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Heart aria-hidden="true" className="text-primary size-5 shrink-0" />
          <h2 className="font-display text-text-primary text-lg leading-snug font-semibold tracking-tight">
            Saved Kitchens
          </h2>
        </div>
        <Badge variant="neutral">{kitchens.length} saved</Badge>
      </CardHeader>

      <CardContent>
        {kitchens.length === 0 ? (
          <div className="bg-surface-muted/60 border-border-subtle flex flex-col items-start gap-3 rounded-[var(--radius-lg)] border p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-text-secondary text-sm">
              You have not saved any home kitchens yet. Tap the heart icon on any kitchen to save it
              here.
            </p>
            <Button asChild variant="outline" size="md" className="shrink-0">
              <Link href={routes.public.kitchens}>Browse Kitchens</Link>
            </Button>
          </div>
        ) : (
          <ul className="divide-border-subtle divide-y">
            {kitchens.map((kitchen) => {
              const isBusy = removingId === kitchen.id;
              return (
                <li
                  key={kitchen.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <Link
                    href={routes.public.kitchen(kitchen.slug)}
                    className="focus-visible:outline-focus-ring group flex min-h-[var(--control-hit-size)] min-w-0 flex-1 items-center gap-3 rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <span className="bg-surface-muted border-border-subtle flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-md)] border">
                      {kitchen.coverImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={kitchen.coverImageUrl}
                          alt=""
                          className="size-full object-cover"
                        />
                      ) : (
                        <UtensilsCrossed aria-hidden="true" className="text-text-tertiary size-4" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="text-text-primary group-hover:text-primary block truncate text-sm font-semibold transition-colors">
                        {kitchen.displayName}
                      </span>
                      <span className="text-text-secondary mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        {kitchen.avgRating !== null && kitchen.reviewCount > 0 ? (
                          <span className="inline-flex items-center gap-0.5 tabular-nums">
                            <Star aria-hidden="true" className="text-warning size-3 fill-current" />
                            {kitchen.avgRating.toFixed(1)} ({kitchen.reviewCount})
                          </span>
                        ) : null}
                        {kitchen.isPureVeg ? <span className="text-success">Pure Veg</span> : null}
                        {!kitchen.isAcceptingOrders ? (
                          <span className="text-text-tertiary">Currently closed</span>
                        ) : null}
                      </span>
                    </span>
                  </Link>

                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    disabled={Boolean(removingId)}
                    isLoading={isBusy}
                    aria-label={`Remove ${kitchen.displayName} from saved kitchens`}
                    onClick={() => void handleRemove(kitchen)}
                    className="text-text-secondary hover:text-error shrink-0 gap-1.5"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    <span>Remove</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
