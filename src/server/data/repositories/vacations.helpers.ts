// src/server/data/repositories/vacations.helpers.ts
// Pure schedule extension & IST cutoff builders for Chef vacation tiffin credit rollover.
import "server-only";

import { addDaysToIsoDate, getIstWeekdayKey } from "@/lib/utils/time";
import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface VacationDateRange {
  readonly startDate: string;
  readonly endDate: string;
}

export interface ReplacementMealDayRow {
  readonly subscription_id: string;
  readonly service_date: string;
  readonly meal_slot: string;
  readonly status: string;
  readonly cutoff_at: string;
}

function isDateWithinRanges(isoDate: string, ranges: readonly VacationDateRange[]): boolean {
  return ranges.some((r) => isoDate >= r.startDate && isoDate <= r.endDate);
}

function buildIstCutoffIso(serviceDate: string, cutoffTimeIst: string): string {
  const cleanTime = cutoffTimeIst.slice(0, 8) || "09:00:00";
  const normalizedTime = cleanTime.length === 5 ? `${cleanTime}:00` : cleanTime;
  const parsed = new Date(`${serviceDate}T${normalizedTime}+05:30`);
  return Number.isNaN(parsed.getTime())
    ? new Date(`${serviceDate}T09:00:00+05:30`).toISOString()
    : parsed.toISOString();
}

function isSundayIsoDate(isoDate: string): boolean {
  const probe = new Date(`${isoDate}T12:00:00+05:30`);
  return getIstWeekdayKey(probe) === "sun";
}

/** Computes non-overlapping replacement `subscription_meal_days` after `maxExistingDate`. */
export function buildReplacementTiffinMealDays(input: {
  readonly subscriptionId: string;
  readonly existingDates: ReadonlySet<string>;
  readonly maxExistingDate: string;
  readonly countToReplace: number;
  readonly serviceDaysMode: string;
  readonly mealSlot: string;
  readonly cutoffTimeIst: string;
  readonly blockedRanges: readonly VacationDateRange[];
}): { readonly rows: readonly ReplacementMealDayRow[]; readonly lastDate: string } {
  const usedDates = new Set(input.existingDates);
  const rows: ReplacementMealDayRow[] = [];
  let cursor = input.maxExistingDate;
  let safetyCounter = 0;

  while (rows.length < input.countToReplace && safetyCounter < 180) {
    safetyCounter += 1;
    cursor = addDaysToIsoDate(cursor, 1);
    if (usedDates.has(cursor)) continue;
    if (isDateWithinRanges(cursor, input.blockedRanges)) continue;
    if (input.serviceDaysMode === "weekdays_6d" && isSundayIsoDate(cursor)) continue;

    usedDates.add(cursor);
    rows.push({
      subscription_id: input.subscriptionId,
      service_date: cursor,
      meal_slot: input.mealSlot,
      status: "scheduled",
      cutoff_at: buildIstCutoffIso(cursor, input.cutoffTimeIst),
    });
  }

  return { rows, lastDate: rows[rows.length - 1]?.service_date ?? cursor };
}

/** Lists active or all scheduled vacations for a kitchen ordered newest-start first. */
export async function listKitchenVacationsRepo(
  client: TypedSupabaseClient,
  kitchenId: string,
  includeCancelled = true
): Promise<Tables<"chef_vacations">[]> {
  let query = client.from("chef_vacations").select("*").eq("kitchen_id", kitchenId);
  if (!includeCancelled) query = query.eq("status", "active");
  const { data, error } = await query.order("start_date", { ascending: false }).limit(30);
  if (error) throw mapPostgresError(error, "Unable to load kitchen vacation schedule.");
  return data ?? [];
}

/** Returns `true` if `kitchenId` has an active vacation covering `serviceDate`. */
export async function isKitchenOnVacationDateRepo(
  client: TypedSupabaseClient,
  kitchenId: string,
  serviceDate: string
): Promise<boolean> {
  const { data, error } = await client
    .from("chef_vacations")
    .select("id")
    .eq("kitchen_id", kitchenId)
    .eq("status", "active")
    .lte("start_date", serviceDate)
    .gte("end_date", serviceDate)
    .limit(1)
    .maybeSingle();

  if (error) throw mapPostgresError(error, "Unable to verify kitchen leave status.");
  return data !== null;
}

/** Counts currently active tiffin subscriptions owned by `kitchenId`. */
export async function countActiveKitchenSubscriptionsRepo(
  svc: TypedSupabaseClient,
  kitchenId: string
): Promise<number> {
  const { count, error } = await svc
    .from("tiffin_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("kitchen_id", kitchenId)
    .eq("status", "active");
  if (error) throw mapPostgresError(error, "Unable to count active tiffins.");
  return count ?? 0;
}
