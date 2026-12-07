// src/server/domains/location/location.service.ts
// Coordinates validation, PostGIS nearby kitchen queries, and demand waitlist submissions.
import "server-only";

import { z } from "zod";

import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { coordinatesSchema, submitLocationWaitlistSchema } from "@/lib/validation/location.schema";
import { authorize } from "@/server/auth/authorize";
import { getRequestVerifiedAuthUser } from "@/server/auth/verified-user";
import {
  countDemandWaitlistForArea,
  hasLocationDemandWaitlistRequest,
  insertLocationDemandWaitlist,
  listNearbyActiveKitchens as listNearbyActiveKitchensRepo,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { tryDispatchAdminAlert } from "@/server/domains/notifications/notification-bus.service";
import { getOpsAlertRuntimeFlags } from "@/server/domains/operations/operations.service";

import type { NearbyActiveKitchenRow } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Validates WGS-84 coordinates and lists active approved kitchens within delivery radius.
 */
export async function listNearbyActiveKitchens(
  lat: number,
  lng: number,
  limit = 30,
  client?: TypedSupabaseClient
): Promise<NearbyActiveKitchenRow[]> {
  const parsed = coordinatesSchema.parse({ lat, lng });
  const validatedLimit = z.number().int().min(1).max(100).parse(limit);
  const db = client ?? (await createServerSupabaseClient());

  return listNearbyActiveKitchensRepo(db, parsed.lat, parsed.lng, validatedLimit);
}

/**
 * Validates and persists a demand waitlist request for an unserviceable area.
 * Supports both signed-in users (with optional pre-filled email) and guest email submissions.
 */
export async function submitLocationDemandWaitlist(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<{ readonly id: string; readonly areaLabel: string }> {
  const parsed = submitLocationWaitlistSchema.parse(input);
  const db = client ?? (await createServerSupabaseClient());

  let userId: string | null = null;
  let sessionEmail: string | null = null;

  try {
    const actor = await authorize({ client: db });
    userId = actor.userId;
    const verified = await getRequestVerifiedAuthUser(db);
    sessionEmail = verified.user?.email ?? null;
  } catch (error: unknown) {
    if (error instanceof AppError && error.code === "UNAUTHORIZED") {
      userId = null;
    } else {
      throw error;
    }
  }

  const normalizedEmail =
    parsed.contactEmail?.trim().toLowerCase() || sessionEmail?.trim().toLowerCase() || null;

  if (!userId && !normalizedEmail) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Please enter a valid email address so we can notify you."
    );
  }

  const created = await insertLocationDemandWaitlist(db, {
    userId,
    contactEmail: normalizedEmail,
    latitude: parsed.latitude,
    longitude: parsed.longitude,
    areaLabel: parsed.areaLabel,
    postalCode: parsed.postalCode?.trim() || null,
  });

  try {
    const svc = createServiceRoleClient();
    const cleanPin = parsed.postalCode?.trim() || null;
    const [count, flags] = await Promise.all([
      countDemandWaitlistForArea(svc, { areaLabel: created.areaLabel, postalCode: cleanPin }),
      getOpsAlertRuntimeFlags(svc).catch(() => ({ demandMilestoneThreshold: 10 })),
    ]);
    const base = flags.demandMilestoneThreshold;
    const milestones = new Set([base, base * 2, base * 5, base * 10]);
    if (milestones.has(count)) {
      const zoneLabel = cleanPin ? `${created.areaLabel} (${cleanPin})` : created.areaLabel;
      const keySegment = (cleanPin ?? created.areaLabel)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 48);
      await tryDispatchAdminAlert(
        {
          category: "admin",
          severity: "info",
          title: `Demand milestone: ${String(count)} requests in ${zoneLabel}`,
          body: `${String(count)} unserved customer requests logged for ${zoneLabel}. Consider onboarding a home kitchen nearby.`,
          actionUrl: routes.admin.demand,
          dedupeKey: `demand-milestone:${keySegment}:${String(count)}`,
          metadata: {
            area_label: created.areaLabel,
            postal_code: cleanPin,
            request_count: count,
          },
        },
        { serviceClient: svc }
      );
    }
  } catch {
    // Non-blocking: demand milestone alerting must never fail waitlist capture.
  }

  return created;
}

/**
 * Checks whether the active signed-in caller has already submitted a demand waitlist request for an area.
 */
export async function hasUserRequestedLocationWaitlist(
  input: {
    readonly areaLabel: string;
    readonly postalCode?: string | null | undefined;
  },
  client?: TypedSupabaseClient
): Promise<boolean> {
  const cleanArea = input.areaLabel.trim();
  if (!cleanArea) {
    return false;
  }

  const db = client ?? (await createServerSupabaseClient());
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) {
    return false;
  }

  return hasLocationDemandWaitlistRequest(db, cleanArea, input.postalCode);
}
