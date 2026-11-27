// tests/unit/money-and-time.test.ts
// Unit tests for integer-paise currency helpers and Asia/Kolkata (IST) date/FY utilities.

import { describe, expect, it } from "vitest";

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
