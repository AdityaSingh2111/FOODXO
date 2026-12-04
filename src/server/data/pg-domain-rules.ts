// src/server/data/pg-domain-rules.ts
// Client-safe table-driven rules mapping Postgres 23514/P0001 messages to safe AppError instances.
import "server-only";

import { AppError } from "@/lib/errors/app-error";

import type { AppErrorCode } from "@/lib/errors/app-error";

interface DomainErrorRule {
  readonly pattern: RegExp;
  readonly code: AppErrorCode;
  readonly message: string;
}

const DOMAIN_ERROR_RULES: readonly DomainErrorRule[] = [
  {
    pattern: /mfa_required|aal2/i,
    code: "MFA_REQUIRED",
    message: "Multi-factor authentication (aal2) verification is required for this operation.",
  },
  {
    pattern: /out_of_stock|insufficient stock|exceeds max_per_order|stock underflow/i,
    code: "OUT_OF_STOCK",
    message: "Requested item quantity exceeds remaining availability.",
  },
  {
    pattern:
      /cutoff_passed|cutoff|cut-off|window has passed|window has expired|marked delivered early/i,
    code: "CUTOFF_PASSED",
    message: "Order or payment window cutoff has already passed.",
  },
  {
    pattern:
      /delivery address locality does not match|outside kitchen delivery radius|kitchen or delivery address unavailable/i,
    code: "VALIDATION_ERROR",
    message: "Delivery address is outside this kitchen's delivery radius or service locality.",
  },
  {
    pattern: /delivery locality is not currently active|selected service locality is unavailable/i,
    code: "VALIDATION_ERROR",
    message: "Selected delivery locality is not currently accepting orders.",
  },
  {
    pattern: /start date must be between today and 60 days/i,
    code: "VALIDATION_ERROR",
    message: "Subscription start date must be between today and 60 days ahead.",
  },
  {
    pattern: /active tiffin plan not found/i,
    code: "NOT_FOUND",
    message: "This tiffin plan is no longer active or unavailable.",
  },
  {
    pattern: /kitchen is not active|not accepting orders/i,
    code: "CONFLICT",
    message: "This kitchen is not currently accepting orders.",
  },
  {
    pattern: /menu schedule is unavailable|menu item unavailable/i,
    code: "CONFLICT",
    message: "Selected meal schedule or dish is no longer available.",
  },
  {
    pattern: /below minimum order/i,
    code: "VALIDATION_ERROR",
    message: "Order subtotal is below the minimum order amount.",
  },
  {
    pattern: /skip_limit_reached/i,
    code: "VALIDATION_ERROR",
    message: "Maximum skip rollover allowance reached for this subscription.",
  },
  {
    pattern: /plan_validity_exceeded/i,
    code: "VALIDATION_ERROR",
    message: "Rollover meal date exceeds this subscription's validity window.",
  },
  {
    pattern: /promo code is invalid or inactive/i,
    code: "VALIDATION_ERROR",
    message: "Promo code is invalid or no longer active.",
  },
  {
    pattern: /outside its validity window/i,
    code: "VALIDATION_ERROR",
    message: "This promo code has expired or is not active yet.",
  },
  {
    pattern: /minimum order requirement/i,
    code: "VALIDATION_ERROR",
    message: "Order subtotal does not meet this promo's minimum order amount.",
  },
  {
    pattern: /promo redemption limit reached/i,
    code: "CONFLICT",
    message: "This promo code has reached its redemption limit.",
  },
  {
    pattern: /already redeemed this promo/i,
    code: "CONFLICT",
    message: "You have already redeemed this promo code.",
  },
  {
    pattern: /valid strictly on your first order/i,
    code: "VALIDATION_ERROR",
    message: "This promo code is valid strictly on first orders.",
  },
  {
    pattern: /already redeemed at this delivery address/i,
    code: "VALIDATION_ERROR",
    message: "This first-order offer has already been redeemed at this delivery address.",
  },
  {
    pattern:
      /already been applied to this order|additional promo discount|discounted grand total must remain positive|promos can only be applied/i,
    code: "VALIDATION_ERROR",
    message: "This promo code cannot be applied to the current order total.",
  },
  {
    pattern: /refund_exceeds_captured|exceeds? verified payment amount|exceeds valid range/i,
    code: "REFUND_EXCEEDS_CAPTURED",
    message: "Cumulative refund amount cannot exceed the verified payment amount.",
  },
  {
    pattern: /12-digit numeric reference/i,
    code: "VALIDATION_ERROR",
    message: "UTR must be an exact 12-digit numeric reference.",
  },
  {
    pattern:
      /duplicate_utr|submitted_utr|uq_payments_submitted_utr_active|has already been submitted/i,
    code: "DUPLICATE_UTR",
    message: "This 12-digit UTR reference has already been submitted for verification.",
  },
  {
    pattern: /amount_mismatch|refund_amount_mismatch|gateway fee .* exceeds/i,
    code: "PRICE_CHANGED",
    message: "Payment amount_mismatch: gateway amount does not match expected INR paise total.",
  },
  {
    pattern: /invalid payment currency/i,
    code: "VALIDATION_ERROR",
    message: "Payment currency_mismatch: only INR payments are accepted.",
  },
  {
    pattern:
      /invalid_state_transition|invalid .*transition|cannot .* from status|not awaiting_payment|awaiting admin verification|utr submission only allowed|utr submission applies only|invalid order\/payment state|only allowed against verified payments|must be in submitted state|must be in requested|must be in approved|cannot be actioned from status|cannot be edited or resubmitted|submitted or approved application cannot be edited|longer pending|cannot be marked paid|cannot be cancelled|only scheduled meals|only active subscriptions|only scheduled or skipped meals/i,
    code: "INVALID_STATE_TRANSITION",
    message: "The requested state transition is not permitted.",
  },
  {
    pattern:
      /rejection reason|rejection notes|rejection admin_notes|feedback note|verification note|admin_notes must be|reason_note must be|cancellation reason|bank reference must be/i,
    code: "VALIDATION_ERROR",
    message: "Please provide a valid note or reference meeting required length rules.",
  },
  {
    pattern: /invalid idempotency|idempotency[_ ]key must be/i,
    code: "VALIDATION_ERROR",
    message: "Request idempotency key is invalid. Please refresh and try again.",
  },
  {
    pattern:
      /inactive user|does not own|not authorised|not authorized|append-only|belongs to another account|actor mismatch|assigned to another account|customer address not found|subscription not found for caller|forbidden meal day|forbidden kitchen/i,
    code: "FORBIDDEN",
    message: "You do not have permission to perform this action.",
  },
  {
    pattern: /at least 18 years old/i,
    code: "VALIDATION_ERROR",
    message: "You must be at least 18 years old.",
  },
  {
    pattern: /fssai/i,
    code: "VALIDATION_ERROR",
    message: "Enter a valid 14-digit FSSAI registration number.",
  },
  {
    pattern: /recipient_phone|private_phone|phone_e164|\+91/i,
    code: "VALIDATION_ERROR",
    message: "Enter a valid 10-digit Indian mobile number (+91XXXXXXXXXX).",
  },
  {
    pattern: /pincode/i,
    code: "VALIDATION_ERROR",
    message: "Enter a valid 6-digit Indian PIN code.",
  },
  {
    pattern: /coordinates out of bounds/i,
    code: "VALIDATION_ERROR",
    message: "Delivery coordinates are outside valid geographic bounds.",
  },
  {
    pattern: /cover image url/i,
    code: "VALIDATION_ERROR",
    message: "Kitchen cover photo must use a valid public HTTPS URL.",
  },
];

/** Matches known Postgres domain/constraint errors to user-safe `AppError` instances. */
export function matchPostgresDomainError(code: string, combinedText: string): AppError | null {
  for (const rule of DOMAIN_ERROR_RULES) {
    if (rule.pattern.test(combinedText)) {
      return new AppError(rule.code, rule.message);
    }
  }

  if (/not found|does not exist/i.test(combinedText) && (code === "P0001" || code === "23514")) {
    return new AppError("NOT_FOUND", "Requested record was not found.");
  }

  return null;
}
