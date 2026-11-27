// src/lib/utils/time.ts
// Pure Asia/Kolkata (IST, UTC+05:30) date, cutoff, and Indian Financial Year utilities.
// Uses fixed +05:30 offset arithmetic because India observes IST year-round with no DST.
import { AppError } from "@/lib/errors/app-error";

const IST_OFFSET_MINUTES = 330;
const MS_PER_MINUTE = 60_000;
const IST_OFFSET_MS = IST_OFFSET_MINUTES * MS_PER_MINUTE;

function assertValidDate(date: Date, label: string): Date {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new AppError("VALIDATION_ERROR", `${label} must be a valid Date instance.`);
  }
  return date;
}

function getIstParts(date: Date): { year: number; month: number; day: number } {
  const valid = assertValidDate(date, "date");
  // Shift UTC timestamp by +05:30 so UTC getters directly reflect Asia/Kolkata calendar fields.
  const istShifted = new Date(valid.getTime() + IST_OFFSET_MS);
  return {
    year: istShifted.getUTCFullYear(),
    month: istShifted.getUTCMonth() + 1,
    day: istShifted.getUTCDate(),
  };
}

/**
 * Formats a `Date` as an `Asia/Kolkata` (IST) calendar date string (`YYYY-MM-DD`).
 */
export function getIstDateString(date: Date): string {
  const { year, month, day } = getIstParts(date);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Returns `true` strictly while `now` is earlier than `cutoffAt`.
 */
export function isBeforeCutoff(now: Date, cutoffAt: Date): boolean {
  const validNow = assertValidDate(now, "now");
  const validCutoff = assertValidDate(cutoffAt, "cutoffAt");
  return validNow.getTime() < validCutoff.getTime();
}

/**
 * Returns the signed fractional minutes remaining from `now` until `target`.
 */
export function minutesUntil(now: Date, target: Date): number {
  const validNow = assertValidDate(now, "now");
  const validTarget = assertValidDate(target, "target");
  return (validTarget.getTime() - validNow.getTime()) / MS_PER_MINUTE;
}

/**
 * Computes the Indian Financial Year code in `YY-YY` format using IST calendar boundaries
 * (April 1 to March 31; e.g., `2026-11-28` -> `"26-27"`, `2027-03-31` -> `"26-27"`, `2027-04-01` -> `"27-28"`).
 */
export function getIndianFinancialYear(date: Date): string {
  const { year, month } = getIstParts(date);
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear % 100).padStart(2, "0")}-${String(endYear % 100).padStart(2, "0")}`;
}
