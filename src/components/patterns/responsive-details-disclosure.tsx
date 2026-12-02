// src/components/patterns/responsive-details-disclosure.tsx
// Collapses verbose sections into a 44px native <details> disclosure below 640px while staying expanded on sm+.
"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/utils/cn";
import { useIsBelowSmViewport } from "@/lib/utils/viewport";

export interface ResponsiveDetailsDisclosureProps {
  /** Concise mobile summary label shown inside the 44px disclosure trigger. */
  readonly summary: string;
  /** Section content collapsed below 640px and rendered expanded at 640px+. */
  readonly children: React.ReactNode;
  /** Optional class applied to the wrapper on desktop or <details> on mobile. */
  readonly className?: string | undefined;
}

/**
 * Renders an accessible native `<details>` accordion on mobile (`< 640px`) and expands children inline on `sm+`.
 */
export function ResponsiveDetailsDisclosure({
  summary,
  children,
  className,
}: ResponsiveDetailsDisclosureProps) {
  const isBelowSm = useIsBelowSmViewport();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!isBelowSm) {
    return <div className={className}>{children}</div>;
  }

  return (
    <details
      open={mobileOpen}
      className={cn(
        "border-border-subtle bg-surface overflow-hidden rounded-[var(--card-radius)] border",
        className
      )}
    >
      <summary
        onClick={(event) => {
          event.preventDefault();
          setMobileOpen((prev) => !prev);
        }}
        className="hover:bg-surface-muted/60 focus-visible:outline-focus-ring flex min-h-[var(--control-hit-size)] cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden"
      >
        <span>{summary}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "text-text-secondary size-4 shrink-0 transition-transform duration-[var(--duration-fast)]",
            mobileOpen && "rotate-180"
          )}
        />
      </summary>
      <div className="border-border-subtle border-t p-3">{children}</div>
    </details>
  );
}
