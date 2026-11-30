// src/features/discovery/instant-search-bar.tsx
// Debounced dish and kitchen search input with 44px clear button and popular dish quick-tags.
"use client";

import { Search, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button, Input } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

export interface InstantSearchBarProps {
  /** Committed URL query string (`""` when cleared). */
  readonly committedQuery: string;
  /** Invoked after 250ms typing debounce or immediate clear. */
  readonly onQueryChange: (nextQuery: string) => void;
  /** Invoked on explicit form submit or dish tag selection. */
  readonly onSubmitQuery: (query: string) => void;
  /** Optional quick dish keywords rendered below when empty. */
  readonly quickTags?: readonly string[] | undefined;
  readonly className?: string | undefined;
}

const DEFAULT_QUICK_TAGS = ["Dal", "Rajma", "Paneer", "Khichdi"] as const;

/**
 * Accessible instant dish + kitchen search bar keeping the `Search home kitchens` label
 * and debounced URL updates cleanly encapsulated.
 */
export function InstantSearchBar({
  committedQuery,
  onQueryChange,
  onSubmitQuery,
  quickTags = DEFAULT_QUICK_TAGS,
  className,
}: InstantSearchBarProps) {
  const [draftQuery, setDraftQuery] = useState(committedQuery);
  const debounceRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  function handleChange(nextValue: string) {
    setDraftQuery(nextValue);
    clearTimer();
    if (nextValue.trim() === committedQuery.trim()) return;
    debounceRef.current = window.setTimeout(() => {
      onQueryChange(nextValue);
    }, 250);
  }

  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearTimer();
    onSubmitQuery(draftQuery);
  }

  return (
    <div className={cn("w-full space-y-2", className)}>
      <form
        id="kitchen-search"
        onSubmit={handleFormSubmit}
        className="flex w-full items-center gap-2"
      >
        <div className="relative flex-1">
          <label htmlFor="kitchen-search-input" className="sr-only">
            Search home kitchens
          </label>
          <Input
            id="kitchen-search-input"
            name="q"
            type="search"
            value={draftQuery}
            onChange={(event) => handleChange(event.target.value)}
            placeholder="Search kitchens or dishes (dal, rajma, thali)..."
            className={draftQuery ? "pr-11" : undefined}
          />
          {draftQuery ? (
            <Button
              type="button"
              variant="ghost"
              size="md"
              aria-label="Clear search"
              onClick={() => {
                clearTimer();
                setDraftQuery("");
                onQueryChange("");
              }}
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

      {!draftQuery && quickTags.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Popular dishes">
          <span className="text-text-tertiary text-xs">Popular:</span>
          {quickTags.map((tag) => (
            <Button
              key={tag}
              type="button"
              variant="ghost"
              size="md"
              onClick={() => {
                clearTimer();
                setDraftQuery(tag);
                onSubmitQuery(tag);
              }}
              className="text-text-secondary hover:text-text-primary px-2.5 text-xs"
            >
              {tag}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
