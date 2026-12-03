// src/features/admin/admin-ops.types.ts
// Client-safe TypeScript interfaces for Admin Live Ops overview, KYC queue, and Demand Radar views.
import type { ChefApplicationStatus } from "@/lib/validation";

export interface FailedWebhookEventView {
  readonly id: string;
  readonly provider: string;
  readonly eventType: string;
  readonly externalEventId: string | null;
  readonly errorMessage: string | null;
  readonly attemptCount: number;
  readonly createdAt: string;
}

export interface FailedOutboxItemView {
  readonly id: string;
  readonly channel: string;
  readonly templateKey: string;
  readonly status: string;
  readonly attempts: number;
  readonly errorMessage: string | null;
  readonly createdAt: string;
}

export interface AdminOpsOverviewView {
  readonly todayIst: string;
  readonly activeSubscriptions: number;
  readonly todayMealsScheduled: number;
  readonly todayMealsDelivered: number;
  readonly todayMealsSkipped: number;
  readonly todaySingleOrders: number;
  readonly pendingOrderUtrs: number;
  readonly pendingSubscriptionUtrs: number;
  readonly pendingPaymentsTotal: number;
  readonly pendingPartnerApplications: number;
  readonly pendingVerificationRequests?: number | undefined;
  readonly pendingRefunds: number;
  readonly totalDemandPings: number;
  readonly failedWebhookCount?: number | undefined;
  readonly failedWebhooks?: readonly FailedWebhookEventView[] | undefined;
  readonly failedOutboxCount?: number | undefined;
  readonly failedOutboxItems?: readonly FailedOutboxItemView[] | undefined;
  readonly hasActionNeeded: boolean;
}

export interface PartnerKycDocLinkView {
  readonly slot: "fssai_certificate" | "identity_proof" | "kitchen_photo";
  readonly label: string;
  readonly objectKey: string | null;
  readonly previewUrl: string | null;
}

export interface PartnerKycQueueItemView {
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
  readonly documents: readonly PartnerKycDocLinkView[];
}

export interface DemandRadarAreaView {
  readonly key: string;
  readonly areaLabel: string;
  readonly postalCode: string | null;
  readonly requestCount: number;
  readonly uniqueContacts: number;
  readonly avgLat: number;
  readonly avgLng: number;
  readonly latestRequestedAt: string;
}

export interface DemandRadarReportView {
  readonly totalPings: number;
  readonly uniqueAreas: number;
  readonly topAreaLabel: string | null;
  readonly areas: readonly DemandRadarAreaView[];
}

export interface AdminCancellableSubscriptionView {
  readonly id: string;
  readonly subscriptionNumber: string;
  readonly status: string;
  readonly totalPaise: number;
  readonly totalCredits: number;
  readonly remainingCredits: number;
  readonly consumedMeals: number;
  readonly remainingMeals: number;
  readonly defaultSingleMealRatePaise: number;
  readonly startDate: string;
  readonly validUntil: string;
  readonly customerName: string;
  readonly kitchenName: string;
  readonly planName: string;
  readonly mealSlot: string;
  readonly serviceDays: string;
  readonly paymentMethod?: string | undefined;
}
