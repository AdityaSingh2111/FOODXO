// src/components/patterns/order-summary-card.tsx
// Server-compatible compact order card presenting kitchen identity, status, dish summary, INR total, and tappable surface.
import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { MoneyDisplay } from "@/components/patterns/money-display";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  StatusIndicator,
} from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import type { StatusIndicatorProps } from "@/components/ui";
import type { ManualUpiPaymentStatus, OrderStatus } from "@/lib/domain/state-machines";

export interface OrderSummaryCardProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** Human-readable order reference number (e.g., ORD-2026-0001). */
  orderNumber: string;
  /** Verified home kitchen display name. */
  kitchenName: string;
  /** Number of items included in the order. */
  itemCount: number;
  /** Optional brief summary of dishes ordered. */
  itemSummary?: string | undefined;
  /** Authoritative order lifecycle state from `ORDER_STATUSES`. */
  status: OrderStatus;
  /** Authoritative grand total in integer paise. */
  totalPaise: number;
  /** Order creation timestamp rendered in IST (`Asia/Kolkata`). */
  createdAt: string | Date;
  /** Optional relative destination link making the whole card tappable. */
  href?: string | undefined;
  /** Label for the optional destination link; defaults to `"View details"`. */
  hrefLabel?: string | undefined;
  /** Optional right-aligned footer action element rendered above the stretched card link. */
  action?: React.ReactNode | undefined;
}

type StatusTone = NonNullable<StatusIndicatorProps["tone"]>;

/**
 * Shared human labels and WCAG AA tones for all 12 approved `OrderStatus` values.
 */
export const ORDER_STATUS_META: Record<OrderStatus, { label: string; tone: StatusTone }> = {
  awaiting_payment: { label: "Awaiting payment", tone: "warning" },
  placed: { label: "Order placed", tone: "info" },
  accepted: { label: "Accepted", tone: "info" },
  preparing: { label: "Preparing", tone: "accent" },
  ready_for_pickup: { label: "Ready for pickup", tone: "accent" },
  out_for_delivery: { label: "Out for delivery", tone: "accent" },
  delivered: { label: "Delivered", tone: "success" },
  completed: { label: "Completed", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  delivery_failed: { label: "Delivery failed", tone: "danger" },
  expired: { label: "Expired", tone: "neutral" },
};

/**
 * Shared human labels and WCAG AA tones for all 6 `ManualUpiPaymentStatus` values.
 */
export const PAYMENT_STATUS_META: Record<
  ManualUpiPaymentStatus,
  { label: string; tone: StatusTone }
> = {
  initiated: { label: "Payment initiated", tone: "warning" },
  submitted: { label: "UTR submitted", tone: "info" },
  under_review: { label: "Under review", tone: "info" },
  verified: { label: "Payment verified", tone: "success" },
  rejected: { label: "UTR rejected", tone: "danger" },
  expired: { label: "Payment expired", tone: "neutral" },
};

const istTimestampFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function formatIstTimestamp(value: string | Date): { iso: string; display: string } {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return { iso: "", display: "Invalid time" };
  }
  return {
    iso: date.toISOString(),
    display: `${istTimestampFormatter.format(date)} IST`,
  };
}

/**
 * Compact responsive order summary card with kitchen-first hierarchy and full-card navigation.
 */
export function OrderSummaryCard({
  orderNumber,
  kitchenName,
  itemCount,
  itemSummary,
  status,
  totalPaise,
  createdAt,
  href,
  hrefLabel = "View details",
  action,
  className,
  ...props
}: OrderSummaryCardProps) {
  const statusMeta = ORDER_STATUS_META[status];
  const timestamp = formatIstTimestamp(createdAt);
  const itemCountLabel = itemCount === 1 ? "1 item" : `${itemCount} items`;

  return (
    <Card
      className={cn(
        "relative overflow-hidden transition-shadow duration-[var(--duration-fast)]",
        href && "hover:shadow-[var(--shadow-md)]",
        className
      )}
      {...props}
    >
      <CardHeader className="gap-1.5 pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="min-w-0 flex-1 truncate text-base sm:text-lg">
            {kitchenName}
          </CardTitle>
          <StatusIndicator label={statusMeta.label} tone={statusMeta.tone} />
        </div>
      </CardHeader>

      <CardContent className="space-y-2 pb-3">
        <div className="text-text-secondary flex items-baseline justify-between gap-3 text-sm">
          <p className="min-w-0 flex-1 truncate">
            <span className="text-text-primary font-medium">{itemCountLabel}</span>
            {itemSummary ? ` · ${itemSummary}` : null}
          </p>
          <MoneyDisplay amountPaise={totalPaise} size="md" />
        </div>

        <div className="text-text-tertiary flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="min-w-0 truncate">
            <time dateTime={timestamp.iso}>{timestamp.display}</time>
            <span> · </span>
            <span className="tabular-nums-currency font-mono uppercase">{orderNumber}</span>
          </p>

          {href && !action ? (
            <Link
              href={href}
              className="text-text-link focus-visible:outline-focus-ring inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] font-semibold after:absolute after:inset-0 after:z-0 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span>{hrefLabel}</span>
              <ChevronRight aria-hidden="true" className="size-3.5" />
            </Link>
          ) : null}
        </div>
      </CardContent>

      {action || (href && action) ? (
        <CardFooter className="border-border-subtle/70 relative z-10 flex-wrap items-center justify-between gap-2 border-t pt-3">
          {href ? (
            <Link
              href={href}
              className="text-text-link focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center gap-0.5 rounded-[var(--radius-sm)] text-xs font-semibold after:absolute after:inset-0 after:z-[-1] focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span>{hrefLabel}</span>
              <ChevronRight aria-hidden="true" className="size-3.5" />
            </Link>
          ) : (
            <span />
          )}
          <div className="relative z-10">{action ?? null}</div>
        </CardFooter>
      ) : null}
    </Card>
  );
}
