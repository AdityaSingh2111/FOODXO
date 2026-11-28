// src/components/patterns/order-timeline.tsx
// Server-compatible vertical timeline rendering immutable order_status_history audit entries in IST.
import { ORDER_STATUS_META } from "@/components/patterns/order-summary-card";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import type { OrderStatus, StateMachineActor } from "@/lib/domain/state-machines";

export interface OrderTimelineEntry {
  /** Immutable row UUID or stable key. */
  id: string;
  /** Previous order state (`null` for initial order creation). */
  fromStatus: OrderStatus | null;
  /** Target order state recorded for this transition. */
  toStatus: OrderStatus;
  /** Authorised actor category that triggered the transition. */
  actorRole: StateMachineActor;
  /** Optional customer/chef/admin note or cancellation reason. */
  reason?: string | null | undefined;
  /** Transition timestamp rendered in IST (`Asia/Kolkata`). */
  changedAt: string | Date;
}

export interface OrderTimelineProps extends Omit<React.ComponentProps<"ol">, "children"> {
  /** Chronological order status history entries ordered oldest-to-newest. */
  entries: readonly OrderTimelineEntry[];
}

const ACTOR_LABELS: Record<StateMachineActor, string> = {
  customer: "Customer",
  chef: "Home Chef",
  admin: "Admin",
  delivery_operator: "Delivery",
  system: "System",
};

const istHistoryFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function formatHistoryTime(value: string | Date): { iso: string; display: string } {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return { iso: "", display: "Invalid time" };
  }
  return {
    iso: date.toISOString(),
    display: `${istHistoryFormatter.format(date)} IST`,
  };
}

/**
 * Chronological vertical audit timeline for `order_status_history` transitions,
 * highlighting the latest transition as the active step.
 */
export function OrderTimeline({ entries, className, ...props }: OrderTimelineProps) {
  if (entries.length === 0) {
    return (
      <p className="text-text-secondary text-sm">
        No status transitions have been recorded for this order yet.
      </p>
    );
  }

  return (
    <ol aria-label="Order status history" className={cn("space-y-4", className)} {...props}>
      {entries.map((entry, index) => {
        const isCurrentStep = index === entries.length - 1;
        const isLast = index === entries.length - 1;
        const toLabel = ORDER_STATUS_META[entry.toStatus].label;
        const fromLabel = entry.fromStatus ? ORDER_STATUS_META[entry.fromStatus].label : null;
        const actorLabel = ACTOR_LABELS[entry.actorRole];
        const timestamp = formatHistoryTime(entry.changedAt);

        return (
          <li
            key={entry.id}
            aria-current={isCurrentStep ? "step" : undefined}
            className="relative flex gap-3 pb-1"
          >
            <div className="flex flex-col items-center">
              <span
                aria-hidden="true"
                className={cn(
                  "mt-1 size-3 shrink-0 rounded-full border-2",
                  isCurrentStep
                    ? "border-primary bg-primary"
                    : "border-border-control bg-surface-raised"
                )}
              />
              {!isLast ? (
                <span aria-hidden="true" className="bg-border-subtle mt-1 w-0.5 flex-1" />
              ) : null}
            </div>

            <div className="min-w-0 flex-1 space-y-1 pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <p
                  className={cn(
                    "font-sans text-sm font-semibold",
                    isCurrentStep ? "text-text-primary" : "text-text-secondary"
                  )}
                >
                  {fromLabel ? `${fromLabel} -> ${toLabel}` : toLabel}
                </p>
                <Badge variant={isCurrentStep ? "accent" : "neutral"}>{actorLabel}</Badge>
              </div>

              {entry.reason ? (
                <p className="text-text-secondary text-sm break-words">{entry.reason}</p>
              ) : null}

              <p className="text-text-tertiary text-xs">
                <time dateTime={timestamp.iso}>{timestamp.display}</time>
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
