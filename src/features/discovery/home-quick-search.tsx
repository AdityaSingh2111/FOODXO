// src/features/discovery/home-quick-search.tsx
// Homepage quick-search bar routing to /kitchens?q=... on submit.
// Preserves ?locality= if an active locality slug is provided.
"use client";

import { Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Input } from "@/components/ui";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils/cn";

export interface HomeQuickSearchProps {
  /** Active locality slug to preserve in the routed URL, if present. */
  readonly activeLocalitySlug?: string | null | undefined;
  readonly className?: string | undefined;
}

/**
 * Lightweight homepage search bar that routes to the kitchens directory
 * with the typed query pre-filled. Zero debounce — only fires on explicit submit
 * or Enter keypress, keeping the homepage lightweight and above-the-fold CTA intact.
 */
export function HomeQuickSearch({ activeLocalitySlug, className }: HomeQuickSearchProps) {
  const [query, setQuery] = useState("");
  const router = useRouter();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    const params = new URLSearchParams();
    if (trimmed) params.set("q", trimmed);
    if (activeLocalitySlug) params.set("locality", activeLocalitySlug);
    const qs = params.toString();
    router.push(`${routes.public.kitchens}${qs ? `?${qs}` : ""}`);
  }

  return (
    <form
      role="search"
      aria-label="Quick kitchen search"
      onSubmit={handleSubmit}
      className={cn("flex w-full items-center gap-2", className)}
    >
      <div className="relative flex-1">
        <label htmlFor="home-quick-search-input" className="sr-only">
          Search dishes or kitchens
        </label>
        <Input
          id="home-quick-search-input"
          name="q"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search dal, paneer, thali, or kitchens..."
          className={query ? "pr-11" : undefined}
          autoComplete="off"
        />
        {query ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            aria-label="Clear search"
            onClick={() => setQuery("")}
            className="text-text-secondary hover:text-text-primary absolute top-0 right-0 min-w-[var(--control-hit-size)] px-0"
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        ) : null}
      </div>
      <Button type="submit" variant="primary" size="md" className="shrink-0">
        <Search aria-hidden="true" className="size-4" />
        <span>Search</span>
      </Button>
    </form>
  );
}
