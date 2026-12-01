// src/lib/validation/common.schema.ts
// Reusable primitive Zod schemas and normalisation helpers shared across domain validations.
import { z } from "zod";

import { appConfig } from "@/config/app";

const INDIAN_PHONE_REGEX = /^\+91[6-9]\d{9}$/;
const INDIAN_PINCODE_REGEX = /^[1-9]\d{5}$/;
const IST_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const IST_TIME_REGEX = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isValidCalendarDate(value: string): boolean {
  if (!IST_DATE_REGEX.test(value)) return false;
  const parts = value.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (year === undefined || month === undefined || day === undefined) return false;
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day
  );
}

/**
 * Normalises common Indian mobile inputs (spaces, dashes, 10-digit, `0`-prefix, `91`-prefix)
 * into `+91XXXXXXXXXX` format prior to strict validation.
 */
export function normalizeIndianPhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s()-]+/g, "");
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^0[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned.slice(1)}`;
  }
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned;
}

/** Validates standard UUID identifiers. */
export const uuidSchema = z.uuid("Invalid UUID identifier.");

/** Validates client- or server-generated idempotency keys (8–128 chars, e.g. UUID v4). */
export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, "Idempotency key must be at least 8 characters.")
  .max(128, "Idempotency key cannot exceed 128 characters.");

/** Strict Indian mobile schema (`+91` followed by 10 digits starting with 6–9). */
export const indianPhoneSchema = z
  .string()
  .trim()
  .regex(
    INDIAN_PHONE_REGEX,
    "Phone number must use +91 followed by 10 digits starting with 6 through 9."
  );

/** Valid 6-digit Indian postal pincode (cannot start with 0). */
export const indianPincodeSchema = z
  .string()
  .trim()
  .regex(INDIAN_PINCODE_REGEX, "Pincode must be a 6-digit number not starting with 0.");

/** Non-negative safe integer amount in paise. */
export const paiseSchema = z
  .number()
  .int("Amount must be an integer in paise.")
  .min(0, "Amount cannot be negative.")
  .max(Number.MAX_SAFE_INTEGER, "Amount exceeds safe integer range.");

/** Strictly positive safe integer amount in paise (> 0). */
export const positivePaiseSchema = z
  .number()
  .int("Amount must be an integer in paise.")
  .min(1, "Amount must be greater than zero.")
  .max(Number.MAX_SAFE_INTEGER, "Amount exceeds safe integer range.");

/** Strict `YYYY-MM-DD` IST calendar date string with calendar-day validity check. */
export const istDateSchema = z
  .string()
  .trim()
  .regex(IST_DATE_REGEX, "Date must use YYYY-MM-DD format.")
  .refine(isValidCalendarDate, "Date is not a valid calendar date.");

/** Strict 24-hour `HH:MM` IST time string. */
export const istTimeSchema = z
  .string()
  .trim()
  .regex(IST_TIME_REGEX, "Time must use 24-hour HH:MM format.");

/** Lowercase hyphen-delimited URL slug. */
export const slugSchema = z
  .string()
  .trim()
  .min(2, "Slug must be at least 2 characters.")
  .max(80, "Slug cannot exceed 80 characters.")
  .regex(SLUG_REGEX, "Slug must contain lowercase letters, numbers, and hyphens only.");

/** Standardised pagination query parameters defaulting to `appConfig.defaultPageSize`. */
export const paginationSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(appConfig.defaultPageSize),
});

export type PaginationInput = z.infer<typeof paginationSchema>;
