// src/lib/utils/time.ts
// Deterministic Asia/Kolkata (IST) calendar date, minute, cutoff, and Financial Year utilities.
import { AppError } from "@/lib/errors/app-error";
import { formatIstDateTime } from "@/lib/utils/ist-format";

const IST_TIMEZONE = "Asia/Kolkata";
const MS_PER_MINUTE = 60_000;

export type IstWeekdayKey = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";

const WEEKDAY_MAP: Readonly<Record<string, IstWeekdayKey>> = {
  sun: "sun",
  mon: "mon",
  tue: "tue",
  wed: "wed",
  thu: "thu",
  fri: "fri",
  sat: "sat",
};

const IST_PARTS_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const IST_WEEKDAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: IST_TIMEZONE,
  weekday: "short",
});

function assertValidDate(date: Date, label: string): Date {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new AppError("VALIDATION_ERROR", `${label} must be a valid Date instance.`);
  }
  return date;
}

/**
 * Extracts numeric calendar date and 24-hour clock components in `Asia/Kolkata` (IST).
 */
export function getIstCalendarParts(date: Date = new Date()): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
} {
  const valid = assertValidDate(date, "date");
  const parts = IST_PARTS_FORMATTER.formatToParts(valid);
  const readPart = (type: Intl.DateTimeFormatPartTypes): number => {
    const raw = parts.find((p) => p.type === type)?.value;
    return raw ? Number.parseInt(raw, 10) : 0;
  };
  const rawHour = readPart("hour");
  return {
    year: readPart("year"),
    month: readPart("month"),
    day: readPart("day"),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: readPart("minute"),
  };
}

/**
 * Formats a `Date` as an `Asia/Kolkata` (IST) calendar date string (`YYYY-MM-DD`).
 */
export function getIstDateString(date: Date = new Date()): string {
  const { year, month, day } = getIstCalendarParts(date);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Returns minutes elapsed since `00:00` IST (`0` to `1439`) for the given instant.
 */
export function getIstMinutesSinceMidnight(date: Date = new Date()): number {
  const { hour, minute } = getIstCalendarParts(date);
  return hour * 60 + minute;
}

/**
 * Returns the lowercase 3-letter weekday key (`"sun"`..`"sat"`) in `Asia/Kolkata`.
 */
export function getIstWeekdayKey(date: Date = new Date()): IstWeekdayKey {
  const valid = assertValidDate(date, "date");
  const token = IST_WEEKDAY_FORMATTER.format(valid).slice(0, 3).toLowerCase();
  return WEEKDAY_MAP[token] ?? "mon";
}

/**
 * Adds a signed integer number of calendar days to an ISO `YYYY-MM-DD` date cleanly in UTC calendar space.
 */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match || !Number.isInteger(days)) {
    throw new AppError("VALIDATION_ERROR", "Invalid ISO date or day offset.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const base = new Date(Date.UTC(year, month - 1, day));
  if (
    base.getUTCFullYear() !== year ||
    base.getUTCMonth() + 1 !== month ||
    base.getUTCDate() !== day
  ) {
    throw new AppError("VALIDATION_ERROR", "Non-existent calendar date.");
  }
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${String(shifted.getUTCFullYear()).padStart(4, "0")}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

export { formatIstDateTime };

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
  const { year, month } = getIstCalendarParts(date);
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear % 100).padStart(2, "0")}-${String(endYear % 100).padStart(2, "0")}`;
}
