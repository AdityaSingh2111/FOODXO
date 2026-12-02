// src/server/actions/admin-ops.actions.ts
// AAL2-enforced Next.js Server Actions for admin Chef KYC onboarding and profile verification reviews.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { reviewChefVerificationRequest } from "@/server/domains/kitchens/chef-verification.service";
import { reviewPartnerApplication } from "@/server/domains/operations/admin-ops.service";

import type { AppResult } from "@/lib/errors/app-error";
import type {
  ReviewChefApplicationRpcResult,
  ReviewVerificationRpcResult,
} from "@/server/data/repositories";

/** Approves, requests changes on, or rejects a submitted home-chef partner application. */
export async function reviewPartnerApplicationAction(
  input: unknown
): Promise<AppResult<ReviewChefApplicationRpcResult>> {
  return runServerAction(async () => {
    const result = await reviewPartnerApplication(input);
    revalidatePath(routes.admin.dashboard);
    revalidatePath(routes.admin.partners);
    revalidatePath(routes.public.partnerApply);
    revalidatePath(routes.chef.dashboard);
    revalidatePath(routes.chef.profile);
    revalidatePath(routes.public.kitchens);
    revalidatePath(routes.public.home);
    return result;
  });
}

/** Approves or rejects a staged chef personal-detail, KYC, or kitchen workspace photo update. */
export async function reviewChefVerificationRequestAction(
  input: unknown
): Promise<AppResult<ReviewVerificationRpcResult>> {
  return runServerAction(async () => {
    const result = await reviewChefVerificationRequest(input);
    revalidatePath(routes.admin.dashboard);
    revalidatePath(routes.admin.partners);
    revalidatePath(routes.chef.dashboard);
    revalidatePath(routes.chef.profile);
    revalidatePath(routes.public.home);
    revalidatePath(routes.public.kitchens);
    return result;
  });
}
