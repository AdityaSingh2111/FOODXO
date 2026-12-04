// src/server/actions/wallet.actions.ts
// Validated Next.js Server Actions for customer wallet passbook reads and AAL2 goodwill grants.
// RBI closed-loop compliant: zero top-up, bank withdrawal, or P2P transfer endpoints exist.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import {
  getCustomerWalletPassbook,
  issueAdminGoodwillCredit,
} from "@/server/domains/payments/wallet.service";

import type { WalletPassbookData } from "@/lib/domain/wallet.types";
import type { AppResult } from "@/lib/errors/app-error";
import type { IssueGoodwillCreditResult } from "@/server/domains/payments/wallet.service";

/** Loads the authenticated caller's wallet balance split and passbook transactions. */
export async function getMyWalletPassbookAction(
  input?: unknown
): Promise<AppResult<WalletPassbookData>> {
  return runServerAction(async () => getCustomerWalletPassbook(input));
}

/** Issues an AAL2 admin-verified capped goodwill promo credit to a customer wallet. */
export async function issueAdminGoodwillCreditAction(
  input: unknown
): Promise<AppResult<IssueGoodwillCreditResult>> {
  return runServerAction(async () => {
    const result = await issueAdminGoodwillCredit(input);
    revalidatePath(routes.admin.refunds);
    revalidatePath(routes.customer.wallet);
    return result;
  });
}
