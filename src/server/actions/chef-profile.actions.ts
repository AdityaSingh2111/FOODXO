// src/server/actions/chef-profile.actions.ts
// Authenticated Chef Server Action submitting private PII, KYC docs, and workspace photos for review.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { submitChefVerificationUpdate } from "@/server/domains/kitchens/chef-verification.service";

import type { AppResult } from "@/lib/errors/app-error";
import type { ChefVerificationRequestView } from "@/server/domains/kitchens/chef-verification.mappers";

/** Stages personal-detail, Govt ID/FSSAI, or kitchen photo updates for mandatory Admin approval. */
export async function submitChefVerificationUpdateAction(
  input: unknown
): Promise<AppResult<ChefVerificationRequestView>> {
  return runServerAction(async () => {
    const saved = await submitChefVerificationUpdate(input);
    revalidatePath(routes.chef.dashboard);
    revalidatePath(routes.chef.profile);
    revalidatePath(routes.admin.dashboard);
    revalidatePath(routes.admin.partners);
    return saved;
  });
}
