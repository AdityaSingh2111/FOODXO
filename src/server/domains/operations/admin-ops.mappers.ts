// src/server/domains/operations/admin-ops.mappers.ts
// Pure server-side mappers and aggregators for Admin Ops KYC queue and GPS demand radar.
import "server-only";

import { buildWaitlistAreaKey } from "@/lib/location/location-cookie";
import {
  CHEF_APPLICATION_STATUSES,
  GUIDELINES_KEYS,
  guidelinesChecklistSchema,
  kycDocKeysSchema,
} from "@/lib/validation";
import { tryCreateR2PresignedGetUrl } from "@/server/adapters/storage/r2-read.adapter";

import type { ChefApplicationStatus } from "@/lib/validation";
import type {
  AdminChefApplicationJoinedRow,
  AdminDailyOpsSummaryRow,
  DemandWaitlistRow,
} from "@/server/data/repositories";

export interface FailedWebhookSummaryView {
  readonly id: string;
  readonly provider: string;
  readonly eventType: string;
  readonly externalEventId: string | null;
  readonly errorMessage: string | null;
  readonly attemptCount: number;
  readonly createdAt: string;
}

export interface FailedOutboxSummaryView {
  readonly id: string;
  readonly channel: string;
  readonly templateKey: string;
  readonly status: string;
  readonly attempts: number;
  readonly errorMessage: string | null;
  readonly createdAt: string;
}

export interface AdminOpsCommandSummary extends AdminDailyOpsSummaryRow {
  readonly todayIst: string;
  readonly pendingPaymentsTotal: number;
  readonly failedWebhookCount?: number | undefined;
  readonly failedWebhooks?: readonly FailedWebhookSummaryView[] | undefined;
  readonly failedOutboxCount?: number | undefined;
  readonly failedOutboxItems?: readonly FailedOutboxSummaryView[] | undefined;
  readonly hasActionNeeded: boolean;
}

export interface PartnerKycDocumentLink {
  readonly slot: "fssai_certificate" | "identity_proof" | "kitchen_photo";
  readonly label: string;
  readonly objectKey: string | null;
  readonly previewUrl: string | null;
}

export interface PartnerKycQueueItem {
  readonly id: string;
  readonly userId: string;
  readonly kitchenName: string;
  readonly applicantName: string;
  readonly applicantEmail: string | null;
  readonly localityName: string;
  readonly addressLine: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly deliveryRadiusKm: number;
  readonly fssaiNumber: string;
  readonly cuisineSummary: string;
  readonly isPureVeg: boolean;
  readonly legalFullName?: string | null | undefined;
  readonly gender?: string | null | undefined;
  readonly dateOfBirth?: string | null | undefined;
  readonly privatePhone?: string | null | undefined;
  readonly allGuidelinesAccepted: boolean;
  readonly guidelinesAcceptedAt: string | null;
  readonly status: ChefApplicationStatus;
  readonly adminNote: string | null;
  readonly createdKitchenId: string | null;
  readonly updatedAt: string;
  readonly documents: readonly PartnerKycDocumentLink[];
}

export interface PartnerKycQueueResponse {
  readonly storageConfigured: boolean;
  readonly applications: readonly PartnerKycQueueItem[];
}

export interface DemandRadarAreaRow {
  readonly key: string;
  readonly areaLabel: string;
  readonly postalCode: string | null;
  readonly requestCount: number;
  readonly uniqueContacts: number;
  readonly avgLat: number;
  readonly avgLng: number;
  readonly latestRequestedAt: string;
}

export interface DemandRadarReport {
  readonly totalPings: number;
  readonly uniqueAreas: number;
  readonly topAreaLabel: string | null;
  readonly areas: readonly DemandRadarAreaRow[];
}

/** Maps a chef application DB row to a KYC queue item with optional presigned R2 URLs. */
export function mapChefApplicationToQueueItem(
  row: AdminChefApplicationJoinedRow,
  storageConfigured: boolean
): PartnerKycQueueItem {
  const checklist = guidelinesChecklistSchema.safeParse(row.guidelines_checklist);
  const allGuidelinesAccepted = checklist.success
    ? GUIDELINES_KEYS.every((k) => checklist.data[k])
    : false;
  const docs = kycDocKeysSchema.safeParse(row.kyc_doc_keys);
  const docKeys = docs.success ? docs.data : {};
  const status = (CHEF_APPLICATION_STATUSES as readonly string[]).includes(row.status)
    ? (row.status as ChefApplicationStatus)
    : "draft";

  const docDescriptors: readonly {
    slot: PartnerKycDocumentLink["slot"];
    label: string;
    objectKey: string | undefined;
  }[] = [
    {
      slot: "fssai_certificate",
      label: "FSSAI Certificate",
      objectKey: docKeys.fssaiCertKey,
    },
    {
      slot: "identity_proof",
      label: "Government ID",
      objectKey: docKeys.govIdKey,
    },
    {
      slot: "kitchen_photo",
      label: "Kitchen Photo",
      objectKey: docKeys.kitchenPhotoKey,
    },
  ];

  const documents: PartnerKycDocumentLink[] = docDescriptors.map((item) => ({
    slot: item.slot,
    label: item.label,
    objectKey: item.objectKey ?? null,
    previewUrl:
      storageConfigured && item.objectKey ? tryCreateR2PresignedGetUrl(item.objectKey) : null,
  }));

  return {
    id: row.id,
    userId: row.user_id,
    kitchenName: row.kitchen_name,
    applicantName: row.applicantName,
    applicantEmail: row.applicantEmail,
    localityName: row.localities?.name ?? "Locality",
    addressLine: row.address_line,
    latitude: row.latitude,
    longitude: row.longitude,
    deliveryRadiusKm: Number(row.delivery_radius_km),
    fssaiNumber: row.fssai_number,
    cuisineSummary: row.cuisine_summary,
    isPureVeg: Boolean(row.is_pure_veg),
    legalFullName: row.legal_full_name,
    gender: row.gender,
    dateOfBirth: row.date_of_birth,
    privatePhone: row.private_phone,
    allGuidelinesAccepted,
    guidelinesAcceptedAt: row.guidelines_accepted_at,
    status,
    adminNote: row.admin_note,
    createdKitchenId: row.created_kitchen_id,
    updatedAt: row.updated_at,
    documents,
  };
}

/** Aggregates unserviceable-area GPS waitlist entries by normalized area and PIN code. */
export function buildDemandRadarReport(rows: readonly DemandWaitlistRow[]): DemandRadarReport {
  const buckets = new Map<
    string,
    {
      areaLabel: string;
      postalCode: string | null;
      requestCount: number;
      contacts: Set<string>;
      latSum: number;
      lngSum: number;
      latestRequestedAt: string;
    }
  >();

  for (const row of rows) {
    const cleanArea = row.area_label.trim();
    const cleanPin = row.postal_code?.trim() || null;
    const key = buildWaitlistAreaKey(cleanArea, cleanPin);
    const contactKey = row.user_id ?? row.contact_email?.trim().toLowerCase() ?? row.id;

    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, {
        areaLabel: cleanArea,
        postalCode: cleanPin,
        requestCount: 1,
        contacts: new Set([contactKey]),
        latSum: row.latitude,
        lngSum: row.longitude,
        latestRequestedAt: row.created_at,
      });
    } else {
      existing.requestCount += 1;
      existing.contacts.add(contactKey);
      existing.latSum += row.latitude;
      existing.lngSum += row.longitude;
      if (row.created_at > existing.latestRequestedAt) {
        existing.latestRequestedAt = row.created_at;
      }
    }
  }

  const areas: DemandRadarAreaRow[] = [...buckets.entries()]
    .map(([key, bucket]) => ({
      key,
      areaLabel: bucket.areaLabel,
      postalCode: bucket.postalCode,
      requestCount: bucket.requestCount,
      uniqueContacts: bucket.contacts.size,
      avgLat: Number((bucket.latSum / bucket.requestCount).toFixed(6)),
      avgLng: Number((bucket.lngSum / bucket.requestCount).toFixed(6)),
      latestRequestedAt: bucket.latestRequestedAt,
    }))
    .sort((a, b) => {
      if (b.requestCount !== a.requestCount) return b.requestCount - a.requestCount;
      return b.latestRequestedAt.localeCompare(a.latestRequestedAt);
    });

  return {
    totalPings: rows.length,
    uniqueAreas: areas.length,
    topAreaLabel: areas[0]?.areaLabel ?? null,
    areas,
  };
}
