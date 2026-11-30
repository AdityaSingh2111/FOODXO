// src/features/navigation/header-search-bar.tsx
// Global 44px+ accessible search bar syncing ?q= on /kitchens (200ms debounce) and routing on submit elsewhere.
"use client";

import { Search, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Button, Input } from "@/components/ui";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils/cn";

export interface HeaderSearchBarProps {
  /** Committed `?q=` value passed from SSR on `/kitchens` to keep external resets in sync. */
  readonly initialQuery?: string | undefined;
  /** Active locality slug preserved when searching from non-directory routes. */
  readonly activeLocalitySlug?: string | undefined;
  /** Optional navigation callback useful in unit tests alongside `router.push`. */
  readonly onNavigate?: ((nextUrl: string) => void) | undefined;
  readonly className?: string | undefined;
}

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
 * Global search bar mounted in `MarketplaceHeader`. Debounces `?q=` updates by 200ms on
 * `/kitchens` (preserving active filters/coordinates) and routes on submit from all other pages.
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

  const [query, setQuery] = useState(initialQuery);
  const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);
  const [prevPathname, setPrevPathname] = useState(pathname);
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

  return (
    <form
      role="search"
      aria-label="Search dishes or kitchens"
      onSubmit={handleSubmit}
      className={cn("flex min-w-0 items-center gap-1.5", className)}
    >
      <div className="relative min-w-0 flex-1">
        <label htmlFor={inputId} className="sr-only">
          Search dishes or kitchens
        </label>
        <Input
          id={inputId}
          name="q"
          type="search"
          value={query}
          onChange={(event) => handleChange(event.target.value)}
          placeholder="Search dal, paneer, thali, or kitchens..."
          autoComplete="off"
          className={cn(
            "min-h-[var(--control-hit-size)] [&::-webkit-search-cancel-button]:appearance-none",
            query ? "pr-11" : "pr-3"
          )}
        />
        {query ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            aria-label="Clear search"
            onClick={handleClear}
            className="text-text-secondary hover:text-text-primary absolute top-0 right-0 min-w-[var(--control-hit-size)] px-0"
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        ) : null}
      </div>

      <Button
        type="submit"
        variant="secondary"
        size="md"
        aria-label="Search"
        className="min-w-[var(--control-hit-size)] shrink-0 px-0"
      >
        <Search aria-hidden="true" className="size-4" />
      </Button>
    </form>
  );
}
