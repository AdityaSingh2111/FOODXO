// src/server/data/repositories/vacations.repo.ts
// Repository for chef_vacations queries, active tiffin auto-extension, and leave cancellation.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { addDaysToIsoDate } from "@/lib/utils/time";
import { mapPostgresError } from "@/server/data/pg-error";
import { insertAuditLog } from "@/server/data/repositories/operations.repo";
import { buildReplacementTiffinMealDays } from "@/server/data/repositories/vacations.helpers";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface VacationImpactedSubscriptionInfo {
  readonly subscriptionId: string;
  readonly subscriptionNumber: string;
  readonly customerId: string;
  readonly pausedMealCount: number;
  readonly extendedUntilDate: string;
}

/** Inserts a vacation leave, pauses overlapping scheduled tiffins, and appends extension meal days. */
export async function scheduleChefVacationAndExtendTiffinsRepo(
  svc: TypedSupabaseClient,
  input: {
    readonly kitchenId: string;
    readonly actorId: string;
    readonly startDate: string;
    readonly endDate: string;
    readonly reason?: string | undefined;
  }
): Promise<{
  readonly vacation: Tables<"chef_vacations">;
  readonly impactedSubscriptions: readonly VacationImpactedSubscriptionInfo[];
  readonly extendedMealsTotal: number;
}> {
  const { data: overlappingVac } = await svc
    .from("chef_vacations")
    .select("id")
    .eq("kitchen_id", input.kitchenId)
    .eq("status", "active")
    .lte("start_date", input.endDate)
    .gte("end_date", input.startDate)
    .limit(1)
    .maybeSingle();
  if (overlappingVac) {
    throw new AppError("CONFLICT", "An active leave already overlaps these selected dates.");
  }

  const { data: vacation, error: insErr } = await svc
    .from("chef_vacations")
    .insert({
      kitchen_id: input.kitchenId,
      start_date: input.startDate,
      end_date: input.endDate,
      reason: input.reason ?? null,
      status: "active",
      created_by: input.actorId,
    })
    .select("*")
    .single();
  if (insErr) throw mapPostgresError(insErr, "Unable to schedule kitchen leave.");

  const [{ data: allActiveVacations }, { data: activeSubs, error: subErr }] = await Promise.all([
    svc
      .from("chef_vacations")
      .select("start_date, end_date")
      .eq("kitchen_id", input.kitchenId)
      .eq("status", "active"),
    svc
      .from("tiffin_subscriptions")
      .select(
        "id, subscription_number, customer_id, start_date, valid_until, max_skips, skips_used, tiffin_plans(meal_slot, cutoff_time_ist, service_days)"
      )
      .eq("kitchen_id", input.kitchenId)
      .eq("status", "active"),
  ]);
  if (subErr) throw mapPostgresError(subErr, "Unable to inspect active kitchen tiffins.");

  const vacRanges = (allActiveVacations ?? []).map((v) => ({
    startDate: v.start_date,
    endDate: v.end_date,
  }));

  const impactedSubscriptions: VacationImpactedSubscriptionInfo[] = [];
  let extendedMealsTotal = 0;
  const nowIso = new Date().toISOString();

  for (const sub of activeSubs ?? []) {
    const { data: mealDays, error: daysErr } = await svc
      .from("subscription_meal_days")
      .select("id, service_date, meal_slot, status")
      .eq("subscription_id", sub.id)
      .order("service_date", { ascending: true });
    if (daysErr) throw mapPostgresError(daysErr, "Unable to inspect tiffin meal schedule.");

    const daysList = mealDays ?? [];
    const overlapping = daysList.filter(
      (d) =>
        d.status === "scheduled" &&
        d.service_date >= input.startDate &&
        d.service_date <= input.endDate
    );
    if (overlapping.length === 0) continue;

    const { error: skipErr } = await svc
      .from("subscription_meal_days")
      .update({ status: "skipped", skipped_at: nowIso })
      .in(
        "id",
        overlapping.map((d) => d.id)
      );
    if (skipErr) throw mapPostgresError(skipErr, "Unable to pause overlapping tiffin dates.");

    const { rows: replacementRows, lastDate } = buildReplacementTiffinMealDays({
      subscriptionId: sub.id,
      existingDates: new Set(daysList.map((d) => d.service_date)),
      maxExistingDate: daysList.reduce(
        (max, d) => (d.service_date > max ? d.service_date : max),
        sub.start_date
      ),
      countToReplace: overlapping.length,
      serviceDaysMode: sub.tiffin_plans?.service_days ?? "everyday",
      mealSlot: sub.tiffin_plans?.meal_slot ?? overlapping[0]?.meal_slot ?? "lunch",
      cutoffTimeIst: sub.tiffin_plans?.cutoff_time_ist ?? "09:00:00",
      blockedRanges: vacRanges,
    });

    if (replacementRows.length > 0) {
      const { error: extErr } = await svc
        .from("subscription_meal_days")
        .insert([...replacementRows]);
      if (extErr) throw mapPostgresError(extErr, "Unable to append replacement tiffin dates.");
    }

    const minValidUntil = addDaysToIsoDate(
      lastDate,
      Math.max(1, sub.max_skips - sub.skips_used + 2)
    );
    if (minValidUntil > sub.valid_until) {
      await svc
        .from("tiffin_subscriptions")
        .update({ valid_until: minValidUntil })
        .eq("id", sub.id);
    }

    extendedMealsTotal += replacementRows.length;
    impactedSubscriptions.push({
      subscriptionId: sub.id,
      subscriptionNumber: sub.subscription_number,
      customerId: sub.customer_id,
      pausedMealCount: overlapping.length,
      extendedUntilDate: lastDate,
    });
  }

  await insertAuditLog(svc, {
    actorId: input.actorId,
    actorRole: "chef",
    action: "chef.vacation.scheduled",
    entityType: "chef_vacations",
    entityId: vacation.id,
    metadata: {
      kitchen_id: input.kitchenId,
      start_date: input.startDate,
      end_date: input.endDate,
      impacted_subscriptions: impactedSubscriptions.length,
      extended_meals_total: extendedMealsTotal,
    },
  });

  return { vacation, impactedSubscriptions, extendedMealsTotal };
}

/** Cancels a future active vacation row for an owning chef and records audit log. */
export async function cancelChefVacationRepo(
  svc: TypedSupabaseClient,
  input: {
    readonly vacationId: string;
    readonly kitchenId: string;
    readonly actorId: string;
    readonly todayIst: string;
  }
): Promise<Tables<"chef_vacations">> {
  const { data: existing, error: findErr } = await svc
    .from("chef_vacations")
    .select("*")
    .eq("id", input.vacationId)
    .eq("kitchen_id", input.kitchenId)
    .maybeSingle();
  if (findErr) throw mapPostgresError(findErr, "Unable to locate scheduled leave.");
  if (!existing) throw new AppError("NOT_FOUND", "Scheduled vacation was not found.");
  if (existing.status !== "active")
    throw new AppError("CONFLICT", "Vacation leave is already cancelled.");
  if (existing.start_date <= input.todayIst) {
    throw new AppError(
      "CONFLICT",
      "Only upcoming future leave dates can be cancelled after tiffin rescheduling."
    );
  }

  const { data: updated, error: updErr } = await svc
    .from("chef_vacations")
    .update({ status: "cancelled" })
    .eq("id", existing.id)
    .select("*")
    .single();
  if (updErr) throw mapPostgresError(updErr, "Unable to cancel scheduled leave.");

  await insertAuditLog(svc, {
    actorId: input.actorId,
    actorRole: "chef",
    action: "chef.vacation.cancelled",
    entityType: "chef_vacations",
    entityId: updated.id,
    metadata: { kitchen_id: input.kitchenId, start_date: updated.start_date },
  });

  return updated;
}
