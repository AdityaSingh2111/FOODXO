// src/features/location/location-search-field.tsx
// Debounced area and PIN code search input powered by /api/location/search.
"use client";

import { MapPin, Search } from "lucide-react";
import { useEffect, useState } from "react";

import { Input } from "@/components/ui";
import { fetchLocationSuggestions } from "@/features/location/location-client-api";

import type { LocationSearchSuggestion } from "@/features/location/location-client-api";

export interface LocationSearchFieldProps {
  /** Called when visitor picks a geocoded area or PIN code suggestion. */
  readonly onSelectSuggestion: (suggestion: LocationSearchSuggestion) => void;
}

/**
 * Accessible debounced search input querying `/api/location/search` with 44px+ suggestion buttons.
 */
export function LocationSearchField({ onSelectSuggestion }: LocationSearchFieldProps) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<readonly LocationSearchSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      const next = await fetchLocationSuggestions(trimmed, controller.signal);
      if (!controller.signal.aborted) {
        setSuggestions(next);
        setIsSearching(false);
      }
    }, 300);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  function handleQueryChange(nextValue: string) {
    setQuery(nextValue);
    if (nextValue.trim().length < 2) {
      setSuggestions([]);
      setIsSearching(false);
    }
  }

  function handlePick(item: LocationSearchSuggestion) {
    setQuery("");
    setSuggestions([]);
    setIsSearching(false);
    onSelectSuggestion(item);
  }

  return (
    <div className="space-y-1.5">
      <label
        htmlFor="location-picker-search"
        className="text-text-secondary flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase"
      >
        <Search aria-hidden="true" className="size-3.5" />
        <span>Search Area or PIN Code</span>
      </label>
      <Input
        id="location-picker-search"
        type="search"
        value={query}
        onChange={(event) => handleQueryChange(event.target.value)}
        placeholder="Enter neighbourhood, street, or 6-digit PIN..."
      />
      {isSearching ? (
        <p className="text-text-tertiary text-xs">Searching areas...</p>
      ) : suggestions.length > 0 ? (
        <ul
          aria-label="Matching areas"
          className="border-border-subtle bg-surface max-h-40 divide-y divide-[var(--color-border-subtle)] overflow-y-auto rounded-[var(--radius-md)] border"
        >
          {suggestions.map((item, idx) => (
            <li key={`${item.lat}-${item.lng}-${idx}`}>
              <button
                type="button"
                onClick={() => handlePick(item)}
                className="hover:bg-surface-muted focus-visible:outline-focus-ring flex min-h-[var(--control-hit-size)] w-full items-start gap-2 px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <MapPin aria-hidden="true" className="text-primary mt-0.5 size-4 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="text-text-primary block truncate font-medium">{item.label}</span>
                  <span className="text-text-secondary block truncate text-xs">
                    {item.sublabel}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
