// tests/unit/money-and-time.test.ts
// Unit tests for integer-paise currency helpers and Asia/Kolkata (IST) date/FY utilities.

import { describe, expect, it } from "vitest";

import { formatRemainingDuration } from "@/components/patterns/cutoff-countdown-banner";
import {
  filterSchedulesBySlot,
  formatScheduleLabel,
  getUniqueMealSlots,
} from "@/features/discovery/schedule-cart-helpers";
import { formatSlotCountdown } from "@/features/discovery/slot-countdown-badge";
import { AppError } from "@/lib/errors/app-error";
import { assertPaise, formatInrFromPaise, paiseToRupees } from "@/lib/utils/money";
import {
  getIndianFinancialYear,
  getIstDateString,
  isBeforeCutoff,
  minutesUntil,
} from "@/lib/utils/time";

describe("Money utilities (integer paise)", () => {
  it("validates safe non-negative integers and rejects floats, negatives, and NaN", () => {
    expect(assertPaise(0)).toBe(0);
    expect(assertPaise(18000)).toBe(18000);
    expect(assertPaise(-500, "adjustment", { allowNegative: true })).toBe(-500);

    expect(() => assertPaise(12.5)).toThrow(AppError);
    expect(() => assertPaise(-1)).toThrow(AppError);
    expect(() => assertPaise(Number.NaN)).toThrow(AppError);
    expect(() => assertPaise(Number.POSITIVE_INFINITY)).toThrow(AppError);
  });

  it("formats INR values cleanly using en-IN grouping and fractional paise", () => {
    expect(formatInrFromPaise(18000)).toBe("₹180");
    expect(formatInrFromPaise(18050)).toBe("₹180.50");
    expect(formatInrFromPaise(10000000)).toBe("₹1,00,000");
    expect(paiseToRupees(18050)).toBe(180.5);
  });
});

describe("IST time & Indian Financial Year utilities", () => {
  it("handles UTC-to-IST midnight rollover accurately", () => {
    // 18:29 UTC = 23:59 IST on Nov 27
    expect(getIstDateString(new Date("2026-11-27T18:29:59Z"))).toBe("2026-11-27");
    // 18:30 UTC = 00:00 IST on Nov 28
    expect(getIstDateString(new Date("2026-11-27T18:30:00Z"))).toBe("2026-11-28");
  });

  it("evaluates cutoff boundaries and minutes remaining accurately", () => {
    const cutoff = new Date("2026-11-28T05:00:00Z"); // 10:30 IST
    const before = new Date("2026-11-28T04:00:00Z"); // 09:30 IST
    const after = new Date("2026-11-28T05:00:01Z");

    expect(isBeforeCutoff(before, cutoff)).toBe(true);
    expect(isBeforeCutoff(cutoff, cutoff)).toBe(false);
    expect(isBeforeCutoff(after, cutoff)).toBe(false);
    expect(minutesUntil(before, cutoff)).toBe(60);
    expect(minutesUntil(after, cutoff)).toBeLessThan(0);
  });

  it("computes Indian Financial Year around March 31 and April 1 IST boundaries", () => {
    expect(getIndianFinancialYear(new Date("2026-11-28T10:00:00+05:30"))).toBe("26-27");
    expect(getIndianFinancialYear(new Date("2027-03-31T23:59:59+05:30"))).toBe("26-27");
    expect(getIndianFinancialYear(new Date("2027-04-01T00:00:00+05:30"))).toBe("27-28");
    // UTC midnight rollover: 2027-03-31 18:30Z is already 2027-04-01 00:00 IST.
    expect(getIndianFinancialYear(new Date("2027-03-31T18:30:00Z"))).toBe("27-28");
  });
});

describe("Integer countdown formatting & storefront slot helpers", () => {
  it("floors fractional countdown minutes so decimals never leak into UI strings", () => {
    expect(formatRemainingDuration(42.348)).toBe("42 min left");
    expect(formatRemainingDuration(59.999)).toBe("59 min left");
    expect(formatRemainingDuration(90.75)).toBe("1 hr 30 min left");
    expect(formatRemainingDuration(60.4)).toBe("1 hr left");
    expect(formatRemainingDuration(120.9)).toBe("2 hr left");
    expect(formatRemainingDuration(1)).toBe("less than 1 minute left");
    expect(formatRemainingDuration(0.4)).toBe("less than 1 minute left");
    expect(formatRemainingDuration(-3.2)).toBe("less than 1 minute left");
    expect(formatRemainingDuration(Number.NaN)).toBe("less than 1 minute left");

    const nowMs = Date.parse("2026-12-01T10:00:00.000Z");
    const fractionalCutoff = new Date(nowMs + 41 * 60_000 + 23_450).toISOString();
    expect(formatSlotCountdown("lunch", fractionalCutoff, nowMs).label).toBe("Lunch closes in 42m");
  });

  it("deduplicates multi-day meal slots canonically and labels Today/Tomorrow dates clearly", () => {
    const base = {
      orderCutoffAt: "2026-12-01T08:00:00.000Z",
      deliveryWindowStart: "2026-12-01T09:00:00.000Z",
      deliveryWindowEnd: "2026-12-01T10:00:00.000Z",
      items: [],
    };
    const schedules = [
      { ...base, id: "s1", serviceDate: "2026-11-30", mealSlot: "dinner" },
      { ...base, id: "s2", serviceDate: "2026-11-30", mealSlot: "breakfast" },
      { ...base, id: "s3", serviceDate: "2026-11-30", mealSlot: "lunch" },
      { ...base, id: "s4", serviceDate: "2026-12-01", mealSlot: "breakfast" },
      { ...base, id: "s5", serviceDate: "2026-12-01", mealSlot: "lunch" },
      { ...base, id: "s6", serviceDate: "2026-12-02", mealSlot: "dinner" },
    ];

    expect(getUniqueMealSlots(schedules)).toEqual(["breakfast", "lunch", "dinner"]);
    expect(filterSchedulesBySlot(schedules, "lunch").map((s) => s.id)).toEqual(["s3", "s5"]);
    expect(filterSchedulesBySlot(schedules, "all")).toHaveLength(6);

    const istNow = new Date("2026-11-30T10:00:00+05:30");
    expect(formatScheduleLabel({ serviceDate: "2026-11-30", mealSlot: "lunch" }, istNow)).toBe(
      "Today · Lunch"
    );
    expect(formatScheduleLabel({ serviceDate: "2026-12-01", mealSlot: "lunch" }, istNow)).toBe(
      "Tomorrow · Lunch"
    );
    expect(formatScheduleLabel({ serviceDate: "2026-12-02", mealSlot: "dinner" }, istNow)).toMatch(
      /02 Dec · Dinner$/
    );
  });
});
