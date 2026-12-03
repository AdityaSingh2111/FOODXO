// src/server/actions/payouts.actions.ts
// AAL2-enforced Next.js Server Actions for creating kitchen payout batches and marking disbursements paid.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import {
  createKitchenPayoutBatch,
  markKitchenPayoutPaid,
} from "@/server/domains/settlements/payouts.service";

import type { PayoutBatchHistoryItemView } from "@/lib/domain/payouts.types";
import type { AppResult } from "@/lib/errors/app-error";

/** Creates a locked settlement payout batch covering unsettled orders & subscriptions. */
export async function createKitchenPayoutBatchAction(
  input: unknown
): Promise<AppResult<PayoutBatchHistoryItemView>> {
  return runServerAction(async () => {
    const created = await createKitchenPayoutBatch(input);
    revalidatePath(routes.admin.payouts);
    revalidatePath(routes.admin.dashboard);
    revalidatePath(routes.chef.payouts);
    revalidatePath(routes.chef.dashboard);
    return created;
  });
}

/** Marks a kitchen payout batch `paid` with a verified bank UTR/NEFT reference and posts ledger entries. */
export async function markKitchenPayoutPaidAction(
  input: unknown
): Promise<AppResult<PayoutBatchHistoryItemView>> {
  return runServerAction(async () => {
    const updated = await markKitchenPayoutPaid(input);
    revalidatePath(routes.admin.payouts);
    revalidatePath(routes.admin.dashboard);
    revalidatePath(routes.chef.payouts);
    revalidatePath(routes.chef.dashboard);
    return updated;
  });
}
