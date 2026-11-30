// src/server/domains/operations/admin-ops.service.ts
// AAL2-enforced Admin Ops service powering /admin KPIs, /admin/partners KYC review, and /admin/demand radar.
import "server-only";

import { reviewChefApplicationSchema } from "@/lib/validation";
import { isR2StorageConfigured } from "@/server/adapters/storage/r2-read.adapter";
import { authorize } from "@/server/auth/authorize";
import {
  getAdminDailyOpsSummary,
  listAdminChefApplications,
  listAdminLocationDemandWaitlist,
  reviewChefApplicationRpc,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import { buildDemandRadarReport, mapChefApplicationToQueueItem } from "./admin-ops.mappers";

import type {
  AdminOpsCommandSummary,
  DemandRadarReport,
  PartnerKycQueueResponse,
} from "./admin-ops.mappers";
import type { ReviewChefApplicationRpcResult } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type {
  AdminOpsCommandSummary,
  DemandRadarAreaRow,
  DemandRadarReport,
  PartnerKycDocumentLink,
  PartnerKycQueueItem,
  PartnerKycQueueResponse,
} from "./admin-ops.mappers";

function getTodayIstDate(): string {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Loads real-time Today IST operational KPIs strictly for `aal2` admin sessions. */
export async function getAdminOpsCommandSummary(
  client?: TypedSupabaseClient
): Promise<AdminOpsCommandSummary> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });

  const todayIst = getTodayIstDate();
  const counts = await getAdminDailyOpsSummary(db, todayIst);
  const pendingPaymentsTotal = counts.pendingOrderUtrs + counts.pendingSubscriptionUtrs;

  return {
    ...counts,
    todayIst,
    pendingPaymentsTotal,
    hasActionNeeded:
      pendingPaymentsTotal > 0 ||
      counts.pendingPartnerApplications > 0 ||
      counts.totalDemandPings > 0,
  };
}

/** Lists chef KYC onboarding applications with presigned R2 preview links when configured. */
export async function listPartnerKycQueue(
  client?: TypedSupabaseClient
): Promise<PartnerKycQueueResponse> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });

  const storageConfigured = isR2StorageConfigured();
  const rows = await listAdminChefApplications(db);
  const applications = rows.map((row) => mapChefApplicationToQueueItem(row, storageConfigured));

  return { storageConfigured, applications };
}

/** Approves, requests changes on, or rejects a chef application as an `aal2` admin. */
export async function reviewPartnerApplication(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<ReviewChefApplicationRpcResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });
  const parsed = reviewChefApplicationSchema.parse(input);
  return reviewChefApplicationRpc(db, parsed);
}

/** Aggregates unserviceable-area GPS waitlist pings by normalized area and PIN code. */
export async function getDemandRadarReport(
  client?: TypedSupabaseClient
): Promise<DemandRadarReport> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });

  const rows = await listAdminLocationDemandWaitlist(db);
  return buildDemandRadarReport(rows);
}
