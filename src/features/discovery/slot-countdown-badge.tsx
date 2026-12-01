// src/features/discovery/slot-countdown-badge.tsx
// Hydration-safe live meal-slot countdown badge refreshing every 30s on discovery cards.
"use client";

import { Clock } from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

export interface SlotCountdownBadgeProps {
  /** Schedule slot identifier (`"breakfast" | "lunch" | "snacks" | "dinner"`). */
  readonly mealSlot: string;
  /** Authoritative ISO timestamp for the next slot's order cut-off. */
  readonly cutoffAt: string;
  /** Optional deterministic ISO timestamp used in tests to avoid wall-clock drift. */
  readonly nowIso?: string | undefined;
  /** Optional class override. */
  readonly className?: string | undefined;
}

const REFRESH_MS = 30_000;

export interface SlotCountdownDisplay {
  readonly variant: "warning" | "accent" | "success" | "neutral";
  readonly label: string;
}

function titleCaseSlot(mealSlot: string): string {
  const clean = mealSlot.trim();
  if (!clean) {
    return "Slot";
  }
  return `${clean.charAt(0).toUpperCase()}${clean.slice(1).toLowerCase()}`;
}

/**
 * Formats crisp human-readable remaining cutoff status with urgency-tiered Badge semantics.
 */
export function formatSlotCountdown(
  mealSlot: string,
  cutoffAt: string,
  nowMs: number
): SlotCountdownDisplay {
  const slotTitle = titleCaseSlot(mealSlot);
  const cutoffMs = Date.parse(cutoffAt);

  if (Number.isNaN(cutoffMs) || cutoffMs <= nowMs) {
    return { variant: "neutral", label: "Closed" };
  }

  const minsRemaining = Math.ceil((cutoffMs - nowMs) / 60_000);
  if (minsRemaining < 60) {
    return {
      variant: "warning",
      label: `${slotTitle} closes in ${Math.max(1, minsRemaining)}m`,
    };
  }

  if (minsRemaining <= 360) {
    const hours = Math.floor(minsRemaining / 60);
    const mins = minsRemaining % 60;
    const duration = mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
    return {
      variant: "accent",
      label: `${slotTitle} closes in ${duration}`,
    };
  }

  return {
    variant: "success",
    label: `Open for ${slotTitle}`,
  };
}

function useSlotCountdownDisplay(
  mealSlot: string,
  cutoffAt: string,
  nowIso?: string
): SlotCountdownDisplay {
  const fixedNowMs = nowIso ? Date.parse(nowIso) : null;
  const [mountedNowMs, setMountedNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (fixedNowMs !== null) {
      return;
    }
    const updateNow = () => setMountedNowMs(Date.now());
    updateNow();
    const timer = window.setInterval(updateNow, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [fixedNowMs]);

  const effectiveNow = fixedNowMs ?? mountedNowMs;
  const slotTitle = titleCaseSlot(mealSlot);
  return effectiveNow === null
    ? { variant: "success", label: `Open for ${slotTitle}` }
    : formatSlotCountdown(mealSlot, cutoffAt, effectiveNow);
}

/**
 * Hydration-safe inline slot countdown text rendered inside 3-line `KitchenCard` metadata lines.
 */
export function SlotCountdownText({
  mealSlot,
  cutoffAt,
  nowIso,
}: Omit<SlotCountdownBadgeProps, "className">) {
  const display = useSlotCountdownDisplay(mealSlot, cutoffAt, nowIso);
  return <span>{display.label}</span>;
}

/**
 * Renders live slot cut-off countdown badges (`< 60m`, `1-6h`, `> 6h`, `Closed`) without SSR
 * hydration drift by deferring wall-clock delta calculation until mount unless `nowIso` is supplied.
 */
export function SlotCountdownBadge({
  mealSlot,
  cutoffAt,
  nowIso,
  className,
}: SlotCountdownBadgeProps) {
  const display = useSlotCountdownDisplay(mealSlot, cutoffAt, nowIso);

  return (
    <Badge
      variant={display.variant}
      className={cn("tabular-nums-currency gap-1.5", className)}
      data-testid="slot-countdown-badge"
    >
      <Clock aria-hidden="true" className="size-3 shrink-0" />
      <span>{display.label}</span>
    </Badge>
  );
}
