// src/lib/utils/ist-format.ts
// Pure Indian Standard Time (Asia/Kolkata) human-readable formatting utilities.

const IST_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const IST_TIME_ONLY_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const IST_SERVICE_DATE_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  weekday: "short",
  day: "2-digit",
  month: "short",
});

/**
 * Formats an ISO string or `Date` into `en-IN` IST date and time (e.g., `29 Nov 2026, 12:30 pm IST`).
 */
export function formatIstDateTime(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return "Invalid time";
  }
  return `${IST_DATE_TIME_FORMATTER.format(date)} IST`;
}

/**
 * Formats a delivery start and end timestamp pair as a compact IST delivery window.
 */
export function formatIstTimeRange(start: string | Date, end: string | Date): string {
  const startDate = typeof start === "string" ? new Date(start) : start;
  const endDate = typeof end === "string" ? new Date(end) : end;
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return "Scheduled delivery window";
  }
  return `${IST_TIME_ONLY_FORMATTER.format(startDate)} – ${IST_TIME_ONLY_FORMATTER.format(endDate)} IST`;
}

/**
 * Formats a `YYYY-MM-DD` IST service date into a readable weekday/month header.
 */
export function formatIstServiceDate(serviceDate: string): string {
  const parsed = new Date(`${serviceDate}T06:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) {
    return serviceDate;
  }
  return IST_SERVICE_DATE_FORMATTER.format(parsed);
}
