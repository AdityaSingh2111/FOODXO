// src/features/pwa/offline-retry-button.tsx
// Accessible 44px+ retry trigger on the PWA offline fallback page.
"use client";

import { RotateCw } from "lucide-react";

import { Button } from "@/components/ui";

/**
 * Reloads the current route when connectivity is restored on the `/offline` fallback screen.
 */
export function OfflineRetryButton() {
  return (
    <Button
      type="button"
      variant="primary"
      size="md"
      onClick={() => {
        window.location.reload();
      }}
    >
      <RotateCw aria-hidden="true" className="size-4" />
      <span>Try Again</span>
    </Button>
  );
}
