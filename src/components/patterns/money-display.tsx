// src/components/patterns/money-display.tsx
// Server-compatible monetary amount display backed by integer-paise formatting and tabular numerals.
import { cn } from "@/lib/utils/cn";
import { formatInrFromPaise } from "@/lib/utils/money";

export type MoneyDisplaySize = "sm" | "md" | "lg";
export type MoneyDisplayTone = "default" | "muted" | "positive" | "danger";

export interface MoneyDisplayProps extends Omit<React.ComponentProps<"span">, "children"> {
  /** Authoritative amount in integer paise. */
  amountPaise: number;
  /** Optional higher comparison amount in integer paise rendered with strikethrough. */
  compareAtPaise?: number | undefined;
  /** Visual size scale. */
  size?: MoneyDisplaySize | undefined;
  /** Semantic ink tone. */
  tone?: MoneyDisplayTone | undefined;
}

const SIZE_CLASSES: Record<MoneyDisplaySize, string> = {
  sm: "text-sm font-semibold leading-5",
  md: "text-base font-semibold leading-6",
  lg: "text-xl font-bold leading-7 tracking-tight",
};

const TONE_CLASSES: Record<MoneyDisplayTone, string> = {
  default: "text-text-primary",
  muted: "text-text-secondary",
  positive: "text-success",
  danger: "text-error",
};

/**
 * Formats integer-paise amounts using `formatInrFromPaise()` with `tabular-nums` alignment
 * to prevent layout shift across dynamic menus, carts, and payout summaries.
 */
export function MoneyDisplay({
  amountPaise,
  compareAtPaise,
  size = "md",
  tone = "default",
  className,
  ...props
}: MoneyDisplayProps) {
  const formattedAmount = formatInrFromPaise(amountPaise);
  const showCompareAt = compareAtPaise !== undefined && compareAtPaise > amountPaise;

  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-1.5", className)} {...props}>
      <span className={cn("tabular-nums-currency", SIZE_CLASSES[size], TONE_CLASSES[tone])}>
        {formattedAmount}
      </span>
      {showCompareAt ? (
        <span className="tabular-nums-currency text-text-tertiary text-xs line-through">
          <span className="sr-only">Original price: </span>
          {formatInrFromPaise(compareAtPaise)}
        </span>
      ) : null}
    </span>
  );
}
