// src/server/actions/admin-ops.actions.ts
// AAL2-enforced Next.js Server Actions for admin Chef KYC partner application review.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { reviewPartnerApplication } from "@/server/domains/operations/admin-ops.service";

import type { AppResult } from "@/lib/errors/app-error";
import type { ReviewChefApplicationRpcResult } from "@/server/data/repositories";

/** Approves, requests changes on, or rejects a submitted home-chef partner application. */
export async function reviewPartnerApplicationAction(
  input: unknown
): Promise<AppResult<ReviewChefApplicationRpcResult>> {
  return runServerAction(async () => {
    const result = await reviewPartnerApplication(input);
    revalidatePath(routes.admin.dashboard);
    revalidatePath(routes.admin.partners);
    revalidatePath(routes.public.partnerApply);
    revalidatePath(routes.public.kitchens);
    revalidatePath(routes.public.home);
    return result;
  });
}
