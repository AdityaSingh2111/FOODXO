// src/components/patterns/cutoff-countdown-banner.tsx
// Client countdown banner reflecting live IST slot order cut-offs via centralised time utilities.
"use client";

import { Clock, Lock } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils/cn";
import { isBeforeCutoff, minutesUntil } from "@/lib/utils/time";

export interface CutoffCountdownBannerProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** Authoritative order cut-off timestamp (ISO string or `Date`). */
  cutoffAt: string | Date;
  /** Optional slot name (e.g., `"Lunch"` or `"Dinner"`). */
  slotLabel?: string | undefined;
}

const REFRESH_INTERVAL_MS = 30_000;

const istCutoffTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/**
 * Formats remaining minutes until cut-off as a whole-integer duration string without decimals.
 */
export function formatRemainingDuration(totalMinutes: number): string {
  const safeMinutes = Number.isFinite(totalMinutes) ? Math.floor(Math.max(0, totalMinutes)) : 0;
  if (safeMinutes <= 1) {
    return "less than 1 minute left";
  }
  if (safeMinutes < 60) {
    return `${safeMinutes} min left`;
  }
  const hours = Math.floor(safeMinutes / 60);
  const mins = safeMinutes % 60;
  return mins === 0 ? `${hours} hr left` : `${hours} hr ${mins} min left`;
}

/**
 * Live IST meal-slot ordering countdown banner updating every 30 seconds and cleanly
 * transitioning to a locked state once the authoritative cut-off passes.
 */
export function CutoffCountdownBanner({
  cutoffAt,
  slotLabel,
  className,
  ...props
}: CutoffCountdownBannerProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, REFRESH_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const parsedCutoff = typeof cutoffAt === "string" ? new Date(cutoffAt) : cutoffAt;
  const open = !Number.isNaN(parsedCutoff.getTime()) && isBeforeCutoff(now, parsedCutoff);
  const remainingMinutes = open ? minutesUntil(now, parsedCutoff) : 0;
  const isUrgent = open && remainingMinutes <= 30;
  const formattedCutoffIst = Number.isNaN(parsedCutoff.getTime())
    ? null
    : `${istCutoffTimeFormatter.format(parsedCutoff)} IST`;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center gap-3 rounded-[var(--card-radius)] border px-4 py-3 font-sans text-sm transition-colors duration-[var(--duration-base)] ease-[var(--ease-standard)] motion-reduce:transition-none",
        !open
          ? "border-border-subtle bg-surface-muted text-text-secondary"
          : isUrgent
            ? "border-warning/30 bg-warning-bg text-warning"
            : "border-border-control/30 bg-info-bg text-info",
        className
      )}
      {...props}
    >
      <span aria-hidden="true" className="inline-flex shrink-0 items-center">
        {open ? <Clock className="size-4" /> : <Lock className="size-4" />}
      </span>

      <div className="min-w-0 flex-1">
        {open ? (
          <p className="leading-snug font-medium">
            {slotLabel ? `${slotLabel} ordering open: ` : "Ordering open: "}
            <span suppressHydrationWarning className="tabular-nums-currency font-semibold">
              {formatRemainingDuration(remainingMinutes)}
            </span>
            {formattedCutoffIst ? (
              <span className="font-normal opacity-90"> (closes {formattedCutoffIst})</span>
            ) : null}
          </p>
        ) : (
          <p className="text-text-primary leading-snug font-semibold">
            {slotLabel
              ? `${slotLabel}: Orders closed for this slot`
              : "Orders closed for this slot"}
          </p>
        )}
      </div>
    </div>
  );
}
