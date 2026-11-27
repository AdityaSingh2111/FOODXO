// src/lib/domain/policy.engine.ts
// Pure business policy evaluators for customer cancellations and cumulative refund capacity.
// Enforces non-over-refunding invariants and cutoff time boundaries without DB dependencies.
import { err, ok } from "@/lib/errors/app-error";
import { minutesUntil } from "@/lib/utils/time";

import type { ManualRefundStatus, OrderStatus } from "@/lib/domain/state-machines";
import type { AppResult } from "@/lib/errors/app-error";

export interface CustomerCancellationInput {
  readonly orderStatus: OrderStatus;
  readonly cancelBeforeAccept: boolean;
  readonly cancelCutoffMinutes: number;
  readonly now: Date;
  readonly deliveryWindowStart: Date;
}

export interface CustomerCancellationDecision {
  readonly allowed: true;
  readonly minutesRemaining: number;
}

export interface ExistingRefundRecord {
  readonly status: ManualRefundStatus;
  readonly amountPaise: number;
}

export interface RefundCapacityDecision {
  readonly allowed: true;
  readonly capturedPaise: number;
  readonly reservedPaise: number;
  readonly remainingPaise: number;
  readonly remainingAfterPaise: number;
}

function isNonNegativeSafeInt(value: number): boolean {
  return (
    Number.isFinite(value) && Number.isInteger(value) && Number.isSafeInteger(value) && value >= 0
  );
}

/**
 * Evaluates whether a customer may self-cancel an order given its current status,
 * runtime configuration, and remaining lead time before the delivery window starts.
 */
export function evaluateCustomerCancellation(
  input: CustomerCancellationInput
): AppResult<CustomerCancellationDecision> {
  if (Number.isNaN(input.now.getTime()) || Number.isNaN(input.deliveryWindowStart.getTime())) {
    return err("VALIDATION_ERROR", "Cancellation timestamps must be valid dates.");
  }

  if (!isNonNegativeSafeInt(input.cancelCutoffMinutes)) {
    return err("VALIDATION_ERROR", "Cancellation cutoff minutes must be a non-negative integer.");
  }

  if (input.orderStatus !== "placed") {
    return err(
      "INVALID_STATE_TRANSITION",
      "Customer self-cancellation is only permitted while the order is in placed state.",
      { orderStatus: input.orderStatus }
    );
  }

  if (!input.cancelBeforeAccept) {
    return err("FORBIDDEN", "Customer cancellation before acceptance is currently disabled.");
  }

  const minutesRemaining = minutesUntil(input.now, input.deliveryWindowStart);
  if (minutesRemaining < input.cancelCutoffMinutes) {
    return err("CUTOFF_PASSED", "Customer cancellation window has passed for this delivery slot.", {
      minutesRemaining,
      cancelCutoffMinutes: input.cancelCutoffMinutes,
    });
  }

  return ok({
    allowed: true,
    minutesRemaining,
  });
}

/**
 * Evaluates whether a newly requested refund fits within the remaining captured payment amount.
 * Sums `requested`, `approved`, and `processed` refunds while releasing `rejected` amounts.
 */
export function evaluateRefundCapacity(
  capturedPaise: number,
  existingRefunds: readonly ExistingRefundRecord[],
  requestedPaise: number
): AppResult<RefundCapacityDecision> {
  if (!isNonNegativeSafeInt(capturedPaise) || capturedPaise <= 0) {
    return err("VALIDATION_ERROR", "Captured payment amount must be a positive integer in paise.");
  }

  if (!isNonNegativeSafeInt(requestedPaise) || requestedPaise <= 0) {
    return err("VALIDATION_ERROR", "Requested refund amount must be a positive integer in paise.");
  }

  let reservedPaise = 0;
  for (const refund of existingRefunds) {
    if (!isNonNegativeSafeInt(refund.amountPaise)) {
      return err("VALIDATION_ERROR", "Existing refund amounts must be non-negative integer paise.");
    }
    // Rejected refunds release capacity; active/completed refunds consume capacity against captured total.
    if (refund.status !== "rejected") {
      reservedPaise += refund.amountPaise;
    }
  }

  const remainingPaise = Math.max(0, capturedPaise - reservedPaise);
  if (requestedPaise > remainingPaise || reservedPaise + requestedPaise > capturedPaise) {
    return err(
      "REFUND_EXCEEDS_CAPTURED",
      "Cumulative refund amount cannot exceed the verified payment amount.",
      {
        capturedPaise,
        reservedPaise,
        remainingPaise,
        requestedPaise,
      }
    );
  }

  return ok({
    allowed: true,
    capturedPaise,
    reservedPaise,
    remainingPaise,
    remainingAfterPaise: remainingPaise - requestedPaise,
  });
}
