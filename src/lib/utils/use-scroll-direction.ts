// src/lib/utils/use-scroll-direction.ts
// Passive scroll listener hook driving mobile header Row-1 collapse without jitter or SSR mismatch.
"use client";

import { useEffect, useState } from "react";

const HEADER_COLLAPSE_MIN_Y = 64;
const DOWNWARD_COLLAPSE_DELTA_PX = 12;

export interface ScrollDirectionState {
  /** `true` when scrolled past 64px downward by >= 12px; immediately `false` on scroll up. */
  readonly isHeaderCollapsed: boolean;
}

/**
 * Tracks vertical scroll direction via a passive `scroll` listener with a 64px top threshold
 * and 12px downward hysteresis so mobile headers collapse smoothly without bounce jitter.
 */
export function useScrollDirection(): ScrollDirectionState {
  const [isHeaderCollapsed, setIsHeaderCollapsed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    let prevY = Math.max(0, window.scrollY);
    let downAnchorY = prevY;
    let collapsed = false;

    function handleScroll(): void {
      const currentY = Math.max(0, window.scrollY);

      if (currentY < HEADER_COLLAPSE_MIN_Y) {
        prevY = currentY;
        downAnchorY = currentY;
        if (collapsed) {
          collapsed = false;
          setIsHeaderCollapsed(false);
        }
        return;
      }

      if (currentY < prevY) {
        // Expand immediately on any upward scroll and reset the downward hysteresis anchor.
        prevY = currentY;
        downAnchorY = currentY;
        if (collapsed) {
          collapsed = false;
          setIsHeaderCollapsed(false);
        }
        return;
      }

      if (currentY > prevY) {
        prevY = currentY;
        if (!collapsed && currentY - downAnchorY >= DOWNWARD_COLLAPSE_DELTA_PX) {
          collapsed = true;
          setIsHeaderCollapsed(true);
        }
      }
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  return { isHeaderCollapsed };
}
