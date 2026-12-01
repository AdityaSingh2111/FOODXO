// src/lib/ui/floating-dock-store.ts
// Ref-counted useSyncExternalStore registry enforcing the single floating dock rule across mobile chrome.
"use client";

import { useEffect, useSyncExternalStore } from "react";

let activeDockCount = 0;
const listeners = new Set<() => void>();

function emitFloatingDockChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribeFloatingDock(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

function getFloatingDockSnapshot(): boolean {
  return activeDockCount > 0;
}

function getFloatingDockServerSnapshot(): boolean {
  return false;
}

function registerFloatingDock(): () => void {
  activeDockCount += 1;
  emitFloatingDockChange();
  let released = false;

  return () => {
    if (released) return;
    released = true;
    activeDockCount = Math.max(0, activeDockCount - 1);
    emitFloatingDockChange();
  };
}

/**
 * Registers an active floating bottom bar (`ActiveOrderPill`, `ScheduleStickyBar`, or top-level
 * floating cart dock) for the lifetime of its visible state so overlapping banners stay suppressed.
 */
export function useRegisterFloatingDock(active: boolean): void {
  useEffect(() => {
    if (!active) {
      return;
    }
    return registerFloatingDock();
  }, [active]);
}

/**
 * Hydration-safe boolean indicating whether any floating bottom dock is currently displayed.
 */
export function useHasActiveFloatingDock(): boolean {
  return useSyncExternalStore(
    subscribeFloatingDock,
    getFloatingDockSnapshot,
    getFloatingDockServerSnapshot
  );
}

/**
 * Resets module-level dock ref counts cleanly between isolated unit/component tests.
 */
export function resetFloatingDockStoreForTests(): void {
  activeDockCount = 0;
  emitFloatingDockChange();
}
