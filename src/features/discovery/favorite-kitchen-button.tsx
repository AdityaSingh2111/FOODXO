// src/features/discovery/favorite-kitchen-button.tsx
// Accessible >=44px optimistic heart toggle button persisting saved home kitchens across public cards & headers.
"use client";

import { Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { routes } from "@/config/routes";
import { useOptionalDiscoveryPersonalization } from "@/features/discovery/discovery-personalization-context";
import { cn } from "@/lib/utils/cn";

export interface FavoriteKitchenButtonProps {
  /** Approved kitchen UUID. */
  readonly kitchenId: string;
  /** Initial SSR favorite state for current customer (`false` when signed out). */
  readonly initialFavorited?: boolean | undefined;
  /** Whether a signed-in user session exists (redirects to login when `false`). */
  readonly isAuthenticated?: boolean | undefined;
  /** Compact photo overlay style (`true` inside cards) vs header pill button (`false`). */
  readonly compactOverlay?: boolean | undefined;
  /** Optional class override. */
  readonly className?: string | undefined;
}

/**
 * Tactile 44px heart toggle with optimistic `aria-pressed` state synced via `/api/favorites/toggle`.
 */
export function FavoriteKitchenButton({
  kitchenId,
  initialFavorited = false,
  isAuthenticated = false,
  compactOverlay = false,
  className,
}: FavoriteKitchenButtonProps) {
  const router = useRouter();
  const personalization = useOptionalDiscoveryPersonalization();
  const effectiveAuthenticated = isAuthenticated || Boolean(personalization?.isAuthenticated);
  const [localOverride, setLocalOverride] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  const favorited =
    localOverride ??
    (personalization?.hydrated
      ? personalization.favoriteKitchenIds.includes(kitchenId)
      : initialFavorited);

  async function handleToggle(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();

    if (!effectiveAuthenticated) {
      const currentPath =
        typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}`
          : routes.public.kitchens;
      router.push(`${routes.auth.login}?redirectTo=${encodeURIComponent(currentPath)}`);
      return;
    }
    if (busy) return;

    const previous = favorited;
    setLocalOverride(!previous);
    setBusy(true);

    try {
      const res = await fetch(routes.api.favoritesToggle, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kitchenId }),
      });
      if (res.status === 401) {
        const currentPath =
          typeof window !== "undefined"
            ? `${window.location.pathname}${window.location.search}`
            : routes.public.kitchens;
        router.push(`${routes.auth.login}?redirectTo=${encodeURIComponent(currentPath)}`);
        return;
      }
      if (!res.ok) {
        setLocalOverride(previous);
        return;
      }
      const data = (await res.json()) as { readonly favorited?: boolean };
      if (typeof data.favorited === "boolean") {
        setLocalOverride(data.favorited);
      }
      router.refresh();
    } catch {
      setLocalOverride(previous);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      data-testid="favorite-kitchen-button"
      aria-pressed={favorited}
      aria-label={favorited ? "Remove kitchen from saved favorites" : "Save kitchen to favorites"}
      disabled={busy}
      onClick={handleToggle}
      className={cn(
        "focus-visible:outline-focus-ring inline-flex size-[var(--control-hit-size)] shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-95",
        compactOverlay
          ? "bg-stone-950/65 text-white backdrop-blur-sm hover:bg-stone-950/85"
          : "border-border-subtle bg-surface text-text-primary hover:bg-surface-muted border",
        className
      )}
    >
      <Heart
        aria-hidden="true"
        className={cn(
          "size-4 transition-colors",
          favorited ? "fill-primary text-primary" : "text-current"
        )}
      />
    </button>
  );
}
