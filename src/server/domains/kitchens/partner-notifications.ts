// src/server/domains/kitchens/partner-notifications.ts
// Non-blocking notification emitters for chef onboarding and verification review workflows.
import "server-only";

import { routes } from "@/config/routes";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import {
  dispatchToActiveAdmins,
  tryDispatchNotification,
} from "@/server/domains/notifications/notification-bus.service";

/** Emits applicant receipt + admin alert when a chef partner application is submitted. */
export async function notifyChefApplicationSubmitted(params: {
  readonly applicationId: string;
  readonly applicantUserId: string;
  readonly kitchenName: string;
}): Promise<void> {
  try {
    const svc = createServiceRoleClient();
    await Promise.allSettled([
      tryDispatchNotification(
        {
          userId: params.applicantUserId,
          category: "partner",
          title: `Application received — ${params.kitchenName}`,
          body: `Your partner onboarding submission for "${params.kitchenName}" is now with our verification team.`,
          actionUrl: routes.public.partnerApply,
          dedupeKey: `partner-submit:cust:${params.applicationId}`,
          metadata: { application_id: params.applicationId, decision: "submitted" },
        },
        { serviceClient: svc }
      ),
      dispatchToActiveAdmins(
        {
          category: "partner",
          severity: "action_required",
          title: `New chef partner application — ${params.kitchenName}`,
          body: `Review "${params.kitchenName}" KYC details in Admin Partners.`,
          actionUrl: routes.admin.partners,
          dedupeKey: `partner-submit:admin:${params.applicationId}`,
        },
        { serviceClient: svc }
      ),
    ]);
  } catch {
    // Non-blocking when service client is unavailable in unit tests.
  }
}

/** Emits chef confirmation and admin alert when a chef stages verification updates. */
export async function notifyVerificationRequestSubmitted(params: {
  readonly requestId: string;
  readonly userId: string;
  readonly kitchenDisplayName: string;
}): Promise<void> {
  try {
    const svc = createServiceRoleClient();
    await Promise.allSettled([
      tryDispatchNotification(
        {
          userId: params.userId,
          category: "partner",
          title: "Verification update submitted",
          body: `Your KYC/profile verification request for ${params.kitchenDisplayName} is pending AAL2 review.`,
          actionUrl: routes.chef.profile,
          dedupeKey: `chef-verify-req:chef:${params.requestId}`,
        },
        { serviceClient: svc }
      ),
      dispatchToActiveAdmins(
        {
          category: "partner",
          severity: "action_required",
          title: `Chef verification request — ${params.kitchenDisplayName}`,
          body: `Review verification documents submitted by ${params.kitchenDisplayName}.`,
          actionUrl: routes.admin.partners,
          dedupeKey: `chef-verify-req:admin:${params.requestId}`,
        },
        { serviceClient: svc }
      ),
    ]);
  } catch {
    // Non-blocking fallback when service role is unavailable.
  }
}

/** Emits chef outcome alert after AAL2 admin reviews a verification request. */
export async function notifyVerificationRequestReviewed(params: {
  readonly requestId: string;
  readonly userId: string;
  readonly decision: "approved" | "rejected";
  readonly adminNotes?: string | undefined;
}): Promise<void> {
  try {
    const svc = createServiceRoleClient();
    await tryDispatchNotification(
      {
        userId: params.userId,
        category: "partner",
        title:
          params.decision === "approved"
            ? "Chef verification approved"
            : "Verification update rejected",
        body:
          params.decision === "approved"
            ? "Your verification update has been approved and applied to your kitchen profile."
            : params.adminNotes
              ? `Verification update rejected: ${params.adminNotes}`
              : "Your verification update was rejected. Check Chef Profile for details.",
        actionUrl: routes.chef.profile,
        dedupeKey: `chef-verify-review:${params.requestId}:${params.decision}`,
        metadata: {
          application_id: params.requestId,
          decision: params.decision,
          ...(params.adminNotes ? { admin_note: params.adminNotes } : {}),
        },
        sendEmail: true,
        emailTemplateKey: "partner_application_decided",
      },
      { serviceClient: svc }
    );
  } catch {
    // Non-blocking fallback when service role is unavailable.
  }
}
