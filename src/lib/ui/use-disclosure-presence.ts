// src/lib/ui/use-disclosure-presence.ts
// Coordinates CSS exit animation presence for accessible dropdown and accordion disclosures.
"use client";

import { useEffect, useState } from "react";

export interface DisclosurePresenceState {
  /** Whether the collapsible region should stay rendered during enter, open, or closing exit. */
  readonly shouldRender: boolean;
  /** Semantic `data-state` attribute driving CSS keyframe choreography. */
  readonly stateAttr: "open" | "closed";
  /** Clears exit presence once the browser finishes the closing keyframe animation. */
  readonly onAnimationEnd: () => void;
}

function canPlayMotionExit(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return false;
  }
  // Exit keyframes rely on design-system tokens/stylesheets loaded in browser environments.
  if (typeof window.getComputedStyle === "function") {
    const easeToken = window
      .getComputedStyle(document.documentElement)
      .getPropertyValue("--ease-standard")
      .trim();
    return easeToken.length > 0;
  }
  return false;
}

/**
 * Delays hiding or unmounting a closing disclosure region when CSS stylesheets and motion
 * preferences allow exit keyframes to complete, collapsing synchronously otherwise.
 */
export function useDisclosurePresence(
  isOpen: boolean,
  exitDurationMs = 200
): DisclosurePresenceState {
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [isExiting, setIsExiting] = useState(false);

  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setIsExiting(false);
    } else if (canPlayMotionExit()) {
      setIsExiting(true);
    }
  }

  useEffect(() => {
    if (!isExiting) {
      return;
    }
    const timer = window.setTimeout(() => {
      setIsExiting(false);
    }, exitDurationMs);
    return () => window.clearTimeout(timer);
  }, [exitDurationMs, isExiting]);

  return {
    shouldRender: isOpen || isExiting,
    stateAttr: isOpen ? "open" : "closed",
    onAnimationEnd: () => {
      if (!isOpen) {
        setIsExiting(false);
      }
    },
  };
}
