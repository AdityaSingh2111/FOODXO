// src/server/domains/notifications/growth-nudges.service.ts
// Evaluates IST pre-cutoff and weekly reorder windows for opted-in users via deduplicated marketing alerts.
import "server-only";

import { routes } from "@/config/routes";
import {
  addDaysToIsoDate,
  getIstDateString,
  getIstMinutesSinceMidnight,
  getIstWeekdayKey,
} from "@/lib/utils/time";
import {
  getAllRuntimeConfigs,
  listFavoriteNudgeTargetsRepo,
  listMarketingOptedInActiveUserIdsRepo,
  listUserIdsWithOrdersSinceRepo,
  listWeeklyReorderCandidatesRepo,
} from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { tryDispatchNotification } from "@/server/domains/notifications/notification-bus.service";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type GrowthNudgeWindow = "lunch_cutoff" | "dinner_cutoff" | "weekly_reorder";

export interface GrowthNudgesRunSummary {
  readonly istDate: string;
  readonly activeWindows: readonly GrowthNudgeWindow[];
  readonly dispatched: number;
  readonly skipped: number;
  readonly disabledReason?: string;
}

/** Evaluates which IST growth nudge windows are currently active (`10:30-11:15`, `17:30-18:15`, `Fri/Sun 18:30-19:30`). */
export function evaluateIstNudgeWindows(now: Date = new Date()): GrowthNudgeWindow[] {
  const minutes = getIstMinutesSinceMidnight(now);
  const weekday = getIstWeekdayKey(now);
  const windows: GrowthNudgeWindow[] = [];

  if (minutes >= 630 && minutes <= 675) {
    windows.push("lunch_cutoff");
  }
  if (minutes >= 1050 && minutes <= 1095) {
    windows.push("dinner_cutoff");
  }
  if ((weekday === "fri" || weekday === "sun") && minutes >= 1110 && minutes <= 1170) {
    windows.push("weekly_reorder");
  }
  return windows;
}

function readNudgesEnabledFlag(
  rows: readonly { readonly key: string; readonly value: unknown }[]
): boolean {
  const row = rows.find((item) => item.key === "growth.nudgesEnabled");
  if (!row) return true;
  return row.value !== false && row.value !== "false";
}

function istMidnightIso(istDate: string): string {
  return `${istDate}T00:00:00+05:30`;
}

/** Dispatches deduplicated `category: "marketing"` cutoff & weekly reorder nudges strictly to opted-in users. */
export async function runOptInGrowthNudges(options?: {
  readonly now?: Date;
  readonly serviceClient?: TypedSupabaseClient;
}): Promise<GrowthNudgesRunSummary> {
  const now = options?.now ?? new Date();
  const istDate = getIstDateString(now);
  const db = options?.serviceClient ?? createServiceRoleClient();
  const configs = await getAllRuntimeConfigs(db);

  if (!readNudgesEnabledFlag(configs)) {
    return {
      istDate,
      activeWindows: [],
      dispatched: 0,
      skipped: 0,
      disabledReason: "nudges_disabled",
    };
  }

  const activeWindows = evaluateIstNudgeWindows(now);
  if (activeWindows.length === 0) {
    return { istDate, activeWindows, dispatched: 0, skipped: 0 };
  }

  const optedInUsers = await listMarketingOptedInActiveUserIdsRepo(db, 250);
  if (optedInUsers.length === 0) {
    return { istDate, activeWindows, dispatched: 0, skipped: 0 };
  }

  let dispatched = 0;
  let skipped = 0;

  for (const windowKind of activeWindows) {
    if (windowKind === "lunch_cutoff" || windowKind === "dinner_cutoff") {
      const slotLabel = windowKind === "lunch_cutoff" ? "lunch" : "dinner";
      const orderedToday = await listUserIdsWithOrdersSinceRepo(db, istMidnightIso(istDate));
      const candidates = optedInUsers.filter((uid) => !orderedToday.has(uid));
      const targets = await listFavoriteNudgeTargetsRepo(db, candidates, 150);

      for (const [userId, kitchen] of targets.entries()) {
        const res = await tryDispatchNotification(
          {
            userId,
            category: "marketing",
            title: `${kitchen.kitchenName} ${slotLabel} cutoff soon`,
            body: `Reserve fresh homestyle ${slotLabel} dishes from ${kitchen.kitchenName} before today's cutoff closes.`,
            actionUrl: routes.public.kitchen(kitchen.kitchenSlug),
            dedupeKey: `nudge:${windowKind}:${istDate}:${userId}`,
            metadata: { windowKind, kitchenSlug: kitchen.kitchenSlug },
          },
          { serviceClient: db }
        );
        if (res.inAppWritten || res.pushScheduled === true) dispatched += 1;
        else skipped += 1;
      }
      continue;
    }

    const recentOrders5d = await listUserIdsWithOrdersSinceRepo(
      db,
      istMidnightIso(addDaysToIsoDate(istDate, -5))
    );
    const dormantOptedIn = optedInUsers.filter((uid) => !recentOrders5d.has(uid));
    const candidates = await listWeeklyReorderCandidatesRepo(
      db,
      dormantOptedIn,
      istMidnightIso(addDaysToIsoDate(istDate, -14)),
      istMidnightIso(addDaysToIsoDate(istDate, -5))
    );

    for (const candidate of candidates) {
      const res = await tryDispatchNotification(
        {
          userId: candidate.userId,
          category: "marketing",
          title: `Missing ${candidate.lastKitchenName}?`,
          body: "Check today's fresh home kitchen menus and reorder your favorite meal in one tap.",
          actionUrl: routes.customer.orders,
          dedupeKey: `nudge:weekly_reorder:${istDate}:${candidate.userId}`,
          metadata: { windowKind: "weekly_reorder", kitchenSlug: candidate.lastKitchenSlug },
        },
        { serviceClient: db }
      );
      if (res.inAppWritten || res.pushScheduled === true) dispatched += 1;
      else skipped += 1;
    }
  }

  return { istDate, activeWindows, dispatched, skipped };
}
