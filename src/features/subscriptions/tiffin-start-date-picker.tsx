// src/features/subscriptions/tiffin-start-date-picker.tsx
// Quick-select start date chips (Tomorrow, Next Monday, Custom date) synced with #tiffin-start-date.
"use client";

import { useRef } from "react";

import { Input } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import { getSlotCutoffPolicyText } from "./types";

import type { TiffinMealSlot, TiffinServiceDays } from "@/lib/validation";

function computeNextMondayDate(minIso: string, maxIso: string): string {
  const parsed = new Date(`${minIso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return minIso;
  const day = parsed.getUTCDay();
  const offsetDays = day === 0 ? 8 : day === 1 ? 7 : (8 - day) % 7;
  parsed.setUTCDate(parsed.getUTCDate() + offsetDays);
  const candidate = parsed.toISOString().slice(0, 10);
  return candidate <= maxIso ? candidate : maxIso;
}

export interface TiffinStartDatePickerProps {
  readonly serviceDays: TiffinServiceDays;
  readonly mealSlot: TiffinMealSlot;
  readonly cutoffTimeIst: string;
  readonly maxSkips: number;
  readonly defaultStartDate: string;
  readonly maxStartDate: string;
  readonly value: string;
  readonly onChange: (nextDate: string) => void;
}

/**
 * Renders 1-tap start date preset chips alongside the native `#tiffin-start-date` picker.
 */
export function TiffinStartDatePicker({
  serviceDays,
  mealSlot,
  cutoffTimeIst,
  maxSkips,
  defaultStartDate,
  maxStartDate,
  value,
  onChange,
}: TiffinStartDatePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const nextMondayDate = computeNextMondayDate(defaultStartDate, maxStartDate);
  const isTomorrow = value === defaultStartDate;
  const isNextMonday = value === nextMondayDate && nextMondayDate !== defaultStartDate;
  const isCustom = !isTomorrow && !isNextMonday;

  const chipClass = (active: boolean) =>
    cn(
      "min-h-[var(--control-hit-size)] rounded-[var(--radius-pill)] border px-3 text-xs font-semibold transition-colors",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2",
      active
        ? "border-brand-primary bg-brand-primary text-text-on-brand"
        : "border-border-subtle bg-surface text-text-secondary hover:text-text-primary hover:bg-surface-muted"
    );

  return (
    <div className="space-y-2">
      <label htmlFor="tiffin-start-date" className="text-text-primary block text-sm font-medium">
        {serviceDays === "weekdays_6d"
          ? "Start date (Sundays skip automatically)"
          : "Start date (Mon–Sun 7-day service)"}
      </label>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Quick start date options">
        <button
          type="button"
          aria-pressed={isTomorrow}
          onClick={() => onChange(defaultStartDate)}
          className={chipClass(isTomorrow)}
        >
          Tomorrow
        </button>
        <button
          type="button"
          aria-pressed={isNextMonday}
          onClick={() => onChange(nextMondayDate)}
          className={chipClass(isNextMonday)}
        >
          Next Monday
        </button>
        <button
          type="button"
          aria-pressed={isCustom}
          onClick={() => inputRef.current?.focus()}
          className={chipClass(isCustom)}
        >
          Custom date
        </button>
      </div>

      <Input
        ref={inputRef}
        id="tiffin-start-date"
        type="date"
        min={defaultStartDate}
        max={maxStartDate}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
      />
      <p className="text-text-secondary text-xs">
        Skip before {getSlotCutoffPolicyText(mealSlot, cutoffTimeIst)} · Up to {maxSkips} skip{" "}
        {maxSkips === 1 ? "rollover" : "rollovers"}.
      </p>
    </div>
  );
}
