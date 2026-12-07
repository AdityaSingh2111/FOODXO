// src/server/actions/admin-ops.actions.ts
// AAL2-enforced Next.js Server Actions for admin Chef KYC reviews and failed outbox replay.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { resolveAndRevalidateSeoSurface } from "@/server/cache/seo-revalidation";
import { reviewChefVerificationRequest } from "@/server/domains/kitchens/chef-verification.service";
import { reviewPartnerApplication } from "@/server/domains/operations/admin-ops.service";
import { retryFailedOutboxItem } from "@/server/domains/operations/outbox-admin.service";

import type { AppResult } from "@/lib/errors/app-error";
import type {
  ReviewChefApplicationRpcResult,
  ReviewVerificationRpcResult,
} from "@/server/data/repositories";
import type { RetryFailedOutboxResult } from "@/server/domains/operations/outbox-admin.service";

/** Approves, requests changes on, or rejects a submitted home-chef partner application. */
export async function reviewPartnerApplicationAction(
  input: unknown
): Promise<AppResult<ReviewChefApplicationRpcResult>> {
  return runServerAction(async () => {
    const result = await reviewPartnerApplication(input);
    if (result.status === "approved") {
      await resolveAndRevalidateSeoSurface({
        kitchenId: result.created_kitchen_id ?? undefined,
        localityScope: true,
      });
    }
    revalidatePath(routes.admin.dashboard);
    revalidatePath(routes.admin.partners);
    revalidatePath(routes.public.partnerApply);
    revalidatePath(routes.chef.dashboard);
    revalidatePath(routes.chef.profile);
    return result;
  });
}

/** Approves or rejects a staged chef personal-detail, KYC, or kitchen workspace photo update. */
export async function reviewChefVerificationRequestAction(
  input: unknown
): Promise<AppResult<ReviewVerificationRpcResult>> {
  return runServerAction(async () => {
    const result = await reviewChefVerificationRequest(input);
    if (result.status === "approved") {
      await resolveAndRevalidateSeoSurface({ kitchenId: result.kitchen_id });
    }
    revalidatePath(routes.admin.dashboard);
    revalidatePath(routes.admin.partners);
    revalidatePath(routes.chef.dashboard);
    revalidatePath(routes.chef.profile);
    return result;
  });
}

/** Resets a permanently failed notification_outbox item to `pending` under AAL2 admin auth. */
export async function retryFailedOutboxItemAction(
  input: unknown
): Promise<AppResult<RetryFailedOutboxResult>> {
  return runServerAction(async () => {
    const result = await retryFailedOutboxItem(input);
    revalidatePath(routes.admin.dashboard);
    return result;
  });
}
