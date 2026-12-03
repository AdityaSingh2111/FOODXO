// src/features/checkout/checkout-header-bar.tsx
// Top kitchen/slot header and cutoff countdown banner rendered inside CheckoutFlow.
import { CutoffCountdownBanner } from "@/components/patterns";
import { formatIstServiceDate, formatIstTimeRange } from "@/lib/utils/ist-format";

export interface CheckoutHeaderBarProps {
  readonly kitchenName: string;
  readonly mealSlot: string;
  readonly serviceDate: string;
  readonly deliveryWindowStart: string;
  readonly deliveryWindowEnd: string;
  readonly orderCutoffAt: string;
  readonly submitError: string | null;
}

/** Displays responsive checkout title, live cutoff countdown, and any inline submission error. */
export function CheckoutHeaderBar({
  kitchenName,
  mealSlot,
  serviceDate,
  deliveryWindowStart,
  deliveryWindowEnd,
  orderCutoffAt,
  submitError,
}: CheckoutHeaderBarProps) {
  return (
    <>
      <div className="space-y-2">
        <div className="sr-only lg:not-sr-only lg:space-y-1.5">
          <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
            Checkout — {kitchenName}
          </h1>
          <p className="text-text-secondary text-sm capitalize">
            {mealSlot} · {formatIstServiceDate(serviceDate)} ·{" "}
            {formatIstTimeRange(deliveryWindowStart, deliveryWindowEnd)}
          </p>
        </div>
        <CutoffCountdownBanner
          cutoffAt={orderCutoffAt}
          slotLabel={mealSlot}
          className="px-3.5 py-2 text-xs sm:px-4 sm:py-3 sm:text-sm"
        />
      </div>

      {submitError ? (
        <div
          role="alert"
          className="border-error/30 bg-error-bg text-error rounded-[var(--card-radius)] border px-4 py-3 text-sm font-medium"
        >
          {submitError}
        </div>
      ) : null}
    </>
  );
}
