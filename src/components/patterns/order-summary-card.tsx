// src/components/patterns/order-summary-card.tsx
// Server-compatible compact order card presenting status, kitchen identity, item summary, INR total, and IST time.
import Link from "next/link";

import { MoneyDisplay } from "@/components/patterns/money-display";
import {
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  StatusIndicator,
} from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import type { StatusIndicatorProps } from "@/components/ui";
import type { OrderStatus } from "@/lib/domain/state-machines";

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
  /** Optional relative destination link for viewing order details. */
  href?: string | undefined;
  /** Label for the optional destination link; defaults to `"View details"`. */
  hrefLabel?: string | undefined;
  /** Optional right-aligned footer action element. */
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
 * Compact responsive order summary card suitable for customer order history,
 * chef order queues, and admin oversight panels.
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
    <Card className={cn("overflow-hidden", className)} {...props}>
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <p className="tabular-nums-currency text-text-secondary text-xs font-medium tracking-wide uppercase">
              {orderNumber}
            </p>
            <CardTitle className="truncate text-base sm:text-lg">{kitchenName}</CardTitle>
          </div>
          <StatusIndicator label={statusMeta.label} tone={statusMeta.tone} />
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5">
        <div className="text-text-secondary flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="min-w-0 truncate">
            <span className="text-text-primary font-medium">{itemCountLabel}</span>
            {itemSummary ? ` · ${itemSummary}` : null}
          </p>
          <MoneyDisplay amountPaise={totalPaise} size="md" />
        </div>

        <p className="text-text-tertiary text-xs">
          Placed on <time dateTime={timestamp.iso}>{timestamp.display}</time>
        </p>
      </CardContent>

      {href || action ? (
        <CardFooter className="border-border-subtle bg-surface flex-wrap justify-between border-t pt-3">
          {href ? (
            <Button asChild variant="outline" size="md">
              <Link href={href}>{hrefLabel}</Link>
            </Button>
          ) : (
            <span />
          )}
          {action ?? null}
        </CardFooter>
      ) : null}
    </Card>
  );
}
