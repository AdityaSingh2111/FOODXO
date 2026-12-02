// src/features/orders/order-progress-stepper.tsx
// Consumer-facing 4-stage visual progress stepper replacing raw FSM arrow logs on /orders/[id].
import { AlertCircle, Check, CircleDot, CreditCard, Utensils } from "lucide-react";

import { cn } from "@/lib/utils/cn";

import type { OrderTimelineEntry } from "@/components/patterns";
import type { OrderStatus } from "@/lib/domain/state-machines";

export interface OrderProgressStepperProps {
  readonly status: OrderStatus;
  readonly entries: readonly OrderTimelineEntry[];
}

interface ConsumerStage {
  readonly key: string;
  readonly label: string;
  readonly matchStatuses: readonly OrderStatus[];
}

const CONSUMER_STAGES: readonly ConsumerStage[] = [
  {
    key: "verified",
    label: "Payment Verified",
    matchStatuses: [
      "placed",
      "accepted",
      "preparing",
      "ready_for_pickup",
      "out_for_delivery",
      "delivered",
      "completed",
    ],
  },
  {
    key: "accepted",
    label: "Chef Accepted",
    matchStatuses: [
      "accepted",
      "preparing",
      "ready_for_pickup",
      "out_for_delivery",
      "delivered",
      "completed",
    ],
  },
  {
    key: "cooking",
    label: "Cooking Fresh",
    matchStatuses: ["preparing", "ready_for_pickup", "out_for_delivery", "delivered", "completed"],
  },
  {
    key: "delivery",
    label: "Out for Delivery",
    matchStatuses: ["out_for_delivery", "delivered", "completed"],
  },
];

const istShortFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function formatShortIst(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  return `${istShortFormatter.format(date)} IST`;
}

function resolveStageTimestamp(
  entries: readonly OrderTimelineEntry[],
  matchStatuses: readonly OrderStatus[]
): string | null {
  const found = entries.find((entry) => matchStatuses.includes(entry.toStatus));
  return found ? formatShortIst(found.changedAt) : null;
}

interface ExceptionBannerMeta {
  readonly title: string;
  readonly copy: string;
  readonly tone: "warning" | "danger" | "neutral";
}

const EXCEPTION_BANNER: Partial<Record<OrderStatus, ExceptionBannerMeta>> = {
  awaiting_payment: {
    title: "Waiting for UPI payment verification",
    copy: "Transfer the exact order amount and submit your 12-digit UTR above. Your order moves straight to the chef once verified.",
    tone: "warning",
  },
  cancelled: {
    title: "Order cancelled",
    copy: "Reserved meal portions have been released. If payment was verified earlier, you can review or request a refund below.",
    tone: "neutral",
  },
  rejected: {
    title: "Order declined by kitchen",
    copy: "The home kitchen could not fulfil this order slot. Support reviews eligible verified payments for manual refund.",
    tone: "danger",
  },
  delivery_failed: {
    title: "Delivery could not be completed",
    copy: "Our team could not hand over this meal within the slot window. Contact Support if you need assistance.",
    tone: "danger",
  },
  expired: {
    title: "Payment window expired",
    copy: "No verified UPI payment was received before slot cut-off, so reserved portions were released automatically.",
    tone: "neutral",
  },
};

function resolveCurrentStageIndex(status: OrderStatus): number {
  switch (status) {
    case "placed":
      return 0;
    case "accepted":
      return 1;
    case "preparing":
    case "ready_for_pickup":
      return 2;
    case "out_for_delivery":
    case "delivered":
    case "completed":
      return 3;
    default:
      return -1;
  }
}

/**
 * Displays a 4-stage visual progress tracker (`Payment Verified` -> `Chef Accepted` -> `Cooking Fresh`
 * -> `Out for Delivery` / `Delivered`) and calm exception banners without developer audit noise.
 */
export function OrderProgressStepper({ status, entries }: OrderProgressStepperProps) {
  const exception = EXCEPTION_BANNER[status];
  const currentIdx = resolveCurrentStageIndex(status);
  const delivered = status === "delivered" || status === "completed";
  const lastEntry = entries.length > 0 ? entries[entries.length - 1] : null;
  const lastReason = lastEntry?.reason?.trim();

  return (
    <div className="space-y-4">
      {exception ? (
        <div
          role="status"
          className={cn(
            "flex items-start gap-3 rounded-[var(--radius-md)] border p-3.5 text-sm",
            exception.tone === "warning"
              ? "border-warning/30 bg-warning-bg text-text-primary"
              : exception.tone === "danger"
                ? "border-error/30 bg-error-bg text-error"
                : "border-border-subtle bg-surface-muted text-text-primary"
          )}
        >
          {status === "awaiting_payment" ? (
            <CreditCard aria-hidden="true" className="text-warning mt-0.5 size-4 shrink-0" />
          ) : (
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          )}
          <div className="space-y-1">
            <p className="font-semibold">{exception.title}</p>
            <p className="text-text-secondary text-xs leading-relaxed">{exception.copy}</p>
            {lastReason ? (
              <p className="text-text-secondary text-xs font-medium">Note: {lastReason}</p>
            ) : null}
            {lastEntry ? (
              <p className="text-text-tertiary text-[11px]">
                {formatShortIst(lastEntry.changedAt)}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <ol aria-label="Order progress" className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:gap-2">
        {CONSUMER_STAGES.map((stage, idx) => {
          const isCompleted =
            currentIdx > idx || (idx === 3 && delivered) || (idx < currentIdx && currentIdx >= 0);
          const isActive = currentIdx === idx && !(idx === 3 && delivered);
          const stageLabel = idx === 3 && delivered ? "Delivered" : stage.label;
          const timeText = resolveStageTimestamp(entries, stage.matchStatuses);

          return (
            <li
              key={stage.key}
              aria-current={isActive ? "step" : undefined}
              className={cn(
                "flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3 sm:flex-col sm:gap-2",
                isCompleted
                  ? "border-success/30 bg-success-bg/50"
                  : isActive
                    ? "border-primary bg-primary-subtle/60"
                    : "border-border-subtle bg-surface-muted/40 opacity-75"
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  isCompleted
                    ? "bg-success text-white"
                    : isActive
                      ? "bg-primary text-primary-fg"
                      : "bg-surface-muted text-text-secondary border-border-subtle border"
                )}
              >
                {isCompleted ? (
                  <Check className="size-3.5" />
                ) : isActive ? (
                  idx === 2 ? (
                    <Utensils className="size-3" />
                  ) : (
                    <CircleDot className="size-3.5" />
                  )
                ) : (
                  idx + 1
                )}
              </span>

              <div className="min-w-0 space-y-0.5">
                <p
                  className={cn(
                    "text-xs font-semibold sm:text-sm",
                    isCompleted || isActive ? "text-text-primary" : "text-text-secondary"
                  )}
                >
                  {stageLabel}
                </p>
                <p className="text-text-tertiary text-[11px]">
                  {timeText ?? (isActive ? "In progress" : isCompleted ? "Done" : "Upcoming")}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
