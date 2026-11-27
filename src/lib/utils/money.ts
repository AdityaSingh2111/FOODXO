// src/lib/utils/money.ts
// Integer-paise validation and INR currency formatting utilities.
// Prevents floating-point rounding drift in monetary calculations.
import { AppError } from "@/lib/errors/app-error";

export interface AssertPaiseOptions {
  /** Allow negative integer paise (e.g., signed adjustments); defaults to false. */
  allowNegative?: boolean | undefined;
}

/**
 * Validates that a monetary amount is a safe integer in paise (and non-negative unless allowed).
 */
export function assertPaise(
  value: number,
  fieldName = "amountPaise",
  options?: AssertPaiseOptions
): number {
  if (!Number.isFinite(value) || !Number.isInteger(value) || !Number.isSafeInteger(value)) {
    throw new AppError("VALIDATION_ERROR", `${fieldName} must be a safe integer in paise.`, {
      fieldName,
      value,
    });
  }
  if (!options?.allowNegative && value < 0) {
    throw new AppError("VALIDATION_ERROR", `${fieldName} cannot be negative.`, {
      fieldName,
      value,
    });
  }
  return value;
}

/**
 * Converts validated integer paise to decimal rupees strictly for display/export readouts.
 */
export function paiseToRupees(paise: number): number {
  const validated = assertPaise(paise, "paise", { allowNegative: true });
  return validated / 100;
}

/**
 * Formats integer paise in `en-IN` INR format (e.g., `18000` -> `₹180`, `18050` -> `₹180.50`).
 */
export function formatInrFromPaise(paise: number): string {
  const validated = assertPaise(paise, "paise", { allowNegative: true });
  const isWholeRupee = validated % 100 === 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: isWholeRupee ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(validated / 100);
}
