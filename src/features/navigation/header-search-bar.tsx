// src/features/navigation/header-search-bar.tsx
// Soft-filled pill search bar rotating craving hints every 3.2s and syncing ?q= on /kitchens.
"use client";

import { Search, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils/cn";
import { usePrefersReducedMotion } from "@/lib/utils/viewport";

export interface HeaderSearchBarProps {
  /** Committed `?q=` value passed from SSR on `/kitchens` to keep external resets in sync. */
  readonly initialQuery?: string | undefined;
  /** Active locality slug preserved when searching from non-directory routes. */
  readonly activeLocalitySlug?: string | undefined;
  /** Optional navigation callback useful in unit tests alongside `router.push`. */
  readonly onNavigate?: ((nextUrl: string) => void) | undefined;
  readonly className?: string | undefined;
}

const SEARCH_HINTS = [
  'Search "Dal Tadka"',
  'Search "Weekly Tiffin"',
  'Search "Paneer Thali"',
  'Search "Aloo Paratha"',
] as const;

const HINT_ROTATION_MS = 3200;

function buildSearchDestination(
  rawQuery: string,
  isDirectoryRoute: boolean,
  activeLocalitySlug?: string
): string {
  const trimmed = rawQuery.trim();

  if (isDirectoryRoute) {
    const currentSearch = typeof window !== "undefined" ? window.location.search : "";
    const params = new URLSearchParams(currentSearch);
    if (trimmed) {
      params.set("q", trimmed);
    } else {
      params.delete("q");
    }
    const qs = params.toString();
    return qs ? `${routes.public.kitchens}?${qs}` : routes.public.kitchens;
  }

  if (!trimmed) {
    return routes.public.kitchens;
  }

  const params = new URLSearchParams();
  params.set("q", trimmed);
  if (activeLocalitySlug && activeLocalitySlug !== "all") {
    params.set("locality", activeLocalitySlug);
  }
  return `${routes.public.kitchens}?${params.toString()}`;
}

/**
 * Global soft-filled search pill mounted in `MarketplaceHeader`. Rotates craving hints every 3.2s
 * while empty/unfocused, debounces `?q=` updates by 200ms on `/kitchens`, and routes on submit elsewhere.
 */
export function HeaderSearchBar({
  initialQuery = "",
  activeLocalitySlug,
  onNavigate,
  className,
}: HeaderSearchBarProps) {
  const pathname = usePathname() ?? routes.public.home;
  const router = useRouter();
  const inputId = useId();
  const isDirectoryRoute = pathname === routes.public.kitchens;
  const prefersReducedMotion = usePrefersReducedMotion();

  const [query, setQuery] = useState(initialQuery);
  const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);
  const [prevPathname, setPrevPathname] = useState(pathname);
  const [hintIndex, setHintIndex] = useState(0);
  const [isFocused, setIsFocused] = useState(false);
  const debounceRef = useRef<number | null>(null);

  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setPrevInitialQuery(initialQuery);
    setQuery(initialQuery);
  } else if (initialQuery !== prevInitialQuery) {
    setPrevInitialQuery(initialQuery);
    // Clear input when external filter reset clears `?q=`, without clobbering active typing.
    if (initialQuery === "" || query === "") {
      setQuery(initialQuery);
    }
  }

  const clearTimer = useCallback(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    if (query.length > 0 || isFocused || prefersReducedMotion) {
      return;
    }

    let intervalId: number | null = null;

    const syncInterval = () => {
      const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
      if (hidden) {
        if (intervalId !== null) {
          window.clearInterval(intervalId);
          intervalId = null;
        }
        return;
      }
      if (intervalId === null) {
        intervalId = window.setInterval(() => {
          setHintIndex((prev) => (prev + 1) % SEARCH_HINTS.length);
        }, HINT_ROTATION_MS);
      }
    };

    syncInterval();
    document.addEventListener("visibilitychange", syncInterval);
    return () => {
      document.removeEventListener("visibilitychange", syncInterval);
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
    };
  }, [isFocused, prefersReducedMotion, query.length]);

  const navigateWithQuery = useCallback(
    (nextValue: string) => {
      const targetUrl = buildSearchDestination(nextValue, isDirectoryRoute, activeLocalitySlug);
      onNavigate?.(targetUrl);
      router.push(targetUrl);
    },
    [activeLocalitySlug, isDirectoryRoute, onNavigate, router]
  );

  function handleChange(nextValue: string) {
    setQuery(nextValue);
    clearTimer();
    if (!isDirectoryRoute) return;

    debounceRef.current = window.setTimeout(() => {
      navigateWithQuery(nextValue);
    }, 200);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearTimer();
    navigateWithQuery(query);
  }

  function handleClear() {
    clearTimer();
    setQuery("");
    if (isDirectoryRoute) {
      navigateWithQuery("");
    }
  }

  const activePlaceholder = prefersReducedMotion
    ? SEARCH_HINTS[0]
    : (SEARCH_HINTS[hintIndex] ?? SEARCH_HINTS[0]);

  return (
    <form
      role="search"
      aria-label="Search dishes or kitchens"
      onSubmit={handleSubmit}
      className={cn("flex min-w-0 items-center", className)}
    >
      <div className="bg-surface-muted/85 focus-within:bg-bg focus-within:border-primary/40 focus-within:outline-focus-ring relative flex min-h-[var(--control-hit-size)] min-w-0 flex-1 items-center rounded-[var(--badge-radius)] border border-transparent shadow-xs transition-colors duration-[var(--duration-fast)] focus-within:outline-2 focus-within:outline-offset-2">
        <Button
          type="submit"
          variant="ghost"
          size="md"
          aria-label="Search"
          className="text-text-secondary hover:text-primary min-w-[var(--control-hit-size)] shrink-0 rounded-[var(--badge-radius)] px-0 hover:bg-transparent"
        >
          <Search aria-hidden="true" className="size-4" />
        </Button>

        <label htmlFor={inputId} className="sr-only">
          Search dishes or kitchens
        </label>
        <input
          id={inputId}
          name="q"
          type="search"
          value={query}
          onChange={(event) => handleChange(event.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          placeholder={activePlaceholder}
          autoComplete="off"
          className={cn(
            "text-text-primary placeholder:text-text-secondary min-h-[var(--control-hit-size)] w-full min-w-0 bg-transparent py-2 pl-0 font-sans text-base focus-visible:outline-none sm:text-sm [&::-webkit-search-cancel-button]:appearance-none",
            query ? "pr-1" : "pr-3.5"
          )}
        />

        {query ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            aria-label="Clear search"
            onClick={handleClear}
            className="text-text-secondary hover:text-text-primary min-w-[var(--control-hit-size)] shrink-0 rounded-[var(--badge-radius)] px-0 hover:bg-transparent"
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        ) : null}
      </div>
    </form>
  );
}
