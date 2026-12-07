// src/server/domains/kitchens/vacations.service.ts
// Manages Chef vacation schedules, active tiffin auto-extension, subscriber notifications, and checkout guards.
import "server-only";

import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { formatIstServiceDate } from "@/lib/utils/ist-format";
import { getIstDateString } from "@/lib/utils/time";
import { cancelChefVacationSchema, scheduleChefVacationSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import { resolveAndRevalidateSeoSurface } from "@/server/cache/seo-revalidation";
import {
  cancelChefVacationRepo,
  countActiveKitchenSubscriptionsRepo,
  isKitchenOnVacationDateRepo,
  listKitchenVacationsRepo,
  scheduleChefVacationAndExtendTiffinsRepo,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { getChefOwnKitchen } from "@/server/domains/kitchens/kitchens.service";
import {
  dispatchToActiveAdmins,
  tryDispatchNotification,
} from "@/server/domains/notifications/notification-bus.service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type {
  ChefVacationPortalState,
  ChefVacationView,
  ScheduleChefVacationResult,
} from "@/lib/domain/vacations.types";
import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

function mapVacationView(row: Tables<"chef_vacations">): ChefVacationView {
  return {
    id: row.id,
    startDate: row.start_date,
    endDate: row.end_date,
    reason: row.reason,
    status: row.status === "cancelled" ? "cancelled" : "active",
    createdAt: row.created_at,
  };
}

/** Loads active & historical leave ranges plus active subscriber count for the Chef portal. */
export async function listChefPortalVacations(
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<ChefVacationPortalState | null> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "chef", client: db });

  const kitchen = await getChefOwnKitchen(db).catch(() => null);
  if (!kitchen) return null;

  const svc = serviceClient ?? createServiceRoleClient();
  const [rows, activeSubscriptionsCount] = await Promise.all([
    listKitchenVacationsRepo(svc, kitchen.id, true),
    countActiveKitchenSubscriptionsRepo(svc, kitchen.id),
  ]);

  return {
    kitchenId: kitchen.id,
    kitchenName: kitchen.display_name,
    todayIst: getIstDateString(),
    activeSubscriptionsCount,
    vacations: rows.map(mapVacationView),
  };
}

/** Schedules Chef leave dates, extends overlapping tiffin schedules, and alerts subscribers. */
export async function scheduleChefVacation(
  input: unknown,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<ScheduleChefVacationResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "chef", client: db });
  await enforceActionRateLimit(
    { key: `chef:vacation:schedule:${actor.userId}`, limit: 10, windowSeconds: 600 },
    "Too many leave updates. Please wait briefly before retrying."
  );

  const parsed = scheduleChefVacationSchema.parse(input);
  const todayIst = getIstDateString();
  if (parsed.startDate < todayIst) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Leave start date must be today or in the future (IST)."
    );
  }

  const kitchen = await getChefOwnKitchen(db);
  const svc = serviceClient ?? createServiceRoleClient();
  const result = await scheduleChefVacationAndExtendTiffinsRepo(svc, {
    kitchenId: kitchen.id,
    actorId: actor.userId,
    startDate: parsed.startDate,
    endDate: parsed.endDate,
    reason: parsed.reason,
  });

  const rangeLabel =
    parsed.startDate === parsed.endDate
      ? formatIstServiceDate(parsed.startDate)
      : `${formatIstServiceDate(parsed.startDate)} – ${formatIstServiceDate(parsed.endDate)}`;

  await Promise.allSettled([
    ...result.impactedSubscriptions.map((sub) =>
      tryDispatchNotification(
        {
          userId: sub.customerId,
          category: "subscription",
          title: `Tiffin schedule extended — ${kitchen.display_name}`,
          body: `${kitchen.display_name} is closed on leave (${rangeLabel}). ${String(sub.pausedMealCount)} meal(s) on ${sub.subscriptionNumber} were shifted cleanly through ${formatIstServiceDate(sub.extendedUntilDate)} with zero credits lost.`,
          actionUrl: routes.customer.subscriptionDetail(sub.subscriptionId),
          dedupeKey: `chef-vacation:${result.vacation.id}:sub:${sub.subscriptionId}`,
          metadata: {
            subscription_id: sub.subscriptionId,
            subscription_number: sub.subscriptionNumber,
            kitchen_name: kitchen.display_name,
            extended_until: formatIstServiceDate(sub.extendedUntilDate),
            paused_meal_count: sub.pausedMealCount,
          },
          sendEmail: true,
          emailTemplateKey: "subscription_vacation_extended",
        },
        { serviceClient: svc }
      )
    ),
    ...(result.impactedSubscriptions.length > 0
      ? [
          dispatchToActiveAdmins(
            {
              category: "partner",
              severity: "info",
              title: `Chef leave scheduled — ${kitchen.display_name}`,
              body: `${kitchen.display_name} scheduled leave (${rangeLabel}), auto-extending ${String(result.impactedSubscriptions.length)} active tiffin subscription(s).`,
              actionUrl: routes.admin.partners,
              dedupeKey: `chef-vacation:admin:${result.vacation.id}`,
              metadata: {
                kitchen_id: kitchen.id,
                vacation_id: result.vacation.id,
                impacted_count: result.impactedSubscriptions.length,
              },
            },
            { serviceClient: svc }
          ),
        ]
      : []),
  ]);

  await resolveAndRevalidateSeoSurface({
    kitchenSlug: kitchen.slug,
    localityId: kitchen.locality_id,
  });

  return {
    vacation: mapVacationView(result.vacation),
    impactedSubscriptionsCount: result.impactedSubscriptions.length,
    extendedMealsTotal: result.extendedMealsTotal,
  };
}

/** Cancels a future active leave row belonging to the authenticated Chef's kitchen. */
export async function cancelChefVacation(
  input: unknown,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<ChefVacationView> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "chef", client: db });
  const parsed = cancelChefVacationSchema.parse(input);
  const kitchen = await getChefOwnKitchen(db);
  const svc = serviceClient ?? createServiceRoleClient();
  const updated = await cancelChefVacationRepo(svc, {
    vacationId: parsed.vacationId,
    kitchenId: kitchen.id,
    actorId: actor.userId,
    todayIst: getIstDateString(),
  });
  await resolveAndRevalidateSeoSurface({
    kitchenSlug: kitchen.slug,
    localityId: kitchen.locality_id,
  });
  return mapVacationView(updated);
}

/** Rejects checkout attempts when a kitchen has an active leave covering `serviceDate`. */
export async function assertKitchenNotOnVacationDate(
  kitchenId: string,
  serviceDate: string,
  client?: TypedSupabaseClient
): Promise<void> {
  const db = client ?? (await createServerSupabaseClient());
  const onLeave = await isKitchenOnVacationDateRepo(db, kitchenId, serviceDate);
  if (onLeave) {
    throw new AppError(
      "VALIDATION_ERROR",
      `This kitchen has scheduled leave on ${formatIstServiceDate(serviceDate)} and is not accepting orders for that date.`
    );
  }
}
