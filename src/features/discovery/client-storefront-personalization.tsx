// src/features/discovery/client-storefront-personalization.tsx
// Hydrates DiscoveryPersonalizationProvider client-side on ISR /kitchens/[slug] when signed in.
"use client";

import { useEffect, useState } from "react";

import { DiscoveryPersonalizationHydrator } from "@/features/discovery/discovery-personalization-context";
import { hasDocumentSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";

import type { StorefrontPersonalizationPayload } from "@/lib/domain/public-shell.types";

/**
 * Fetches storefront favorites, addresses, and chef-reply capability only when an auth cookie is
 * present so ISR `/kitchens/[slug]` executes zero server cookie reads.
 */
export function ClientStorefrontPersonalization({ kitchenId }: { readonly kitchenId: string }) {
  const [payload, setPayload] = useState<StorefrontPersonalizationPayload | null>(null);

  useEffect(() => {
    if (!hasDocumentSupabaseAuthCookie()) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    void fetch(`/api/kitchens/personalization?kitchenId=${encodeURIComponent(kitchenId)}`, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as StorefrontPersonalizationPayload;
      })
      .then((data) => {
        if (!cancelled && data && data.isAuthenticated) {
          setPayload(data);
        }
      })
      .catch(() => {
        // Non-blocking fallback cleanly preserves public browsing on transient outages.
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [kitchenId]);

  return payload ? <DiscoveryPersonalizationHydrator value={payload} /> : null;
}
