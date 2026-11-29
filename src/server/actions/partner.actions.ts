// src/server/actions/partner.actions.ts
// Validated Server Actions for self-serve chef partner onboarding, KYC R2 upload URLs, and daily prep delivery.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { markChefSubscriptionMealDelivered } from "@/server/domains/kitchens/daily-prep.service";
import {
  requestPartnerKycUploadUrl,
  submitCurrentUserChefApplication,
} from "@/server/domains/kitchens/partner-onboarding.service";

import type { AppResult } from "@/lib/errors/app-error";
import type {
  MarkMealDeliveredRpcResult,
  UpsertChefApplicationRpcResult,
} from "@/server/data/repositories";
import type { PartnerKycUploadUrlResponse } from "@/server/domains/kitchens/partner-onboarding.service";

/** Saves a draft or submits the caller's 4-step chef onboarding application. */
export async function submitChefApplicationAction(
  input: unknown
): Promise<AppResult<UpsertChefApplicationRpcResult>> {
  return runServerAction(async () => {
    const result = await submitCurrentUserChefApplication(input);
    revalidatePath(routes.public.partnerApply);
    revalidatePath(routes.chef.dashboard);
    return result;
  });
}

/** Generates a short-lived private R2 upload URL for partner onboarding KYC documents. */
export async function requestPartnerKycUploadUrlAction(
  input: unknown
): Promise<AppResult<PartnerKycUploadUrlResponse>> {
  return runServerAction(async () => requestPartnerKycUploadUrl(input));
}

/** Marks a scheduled tiffin subscriber meal delivered from the chef's Daily Batch Prep Sheet. */
export async function markSubscriptionMealDeliveredAction(
  input: unknown
): Promise<AppResult<MarkMealDeliveredRpcResult>> {
  return runServerAction(async () => {
    const result = await markChefSubscriptionMealDelivered(input);
    revalidatePath(routes.chef.prep);
    revalidatePath(routes.customer.subscriptions);
    return result;
  });
}
