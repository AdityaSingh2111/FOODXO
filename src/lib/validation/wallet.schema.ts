// src/lib/validation/wallet.schema.ts
// Zod validation schemas for Platform Credits Wallet passbook queries and AAL2 goodwill grants.
// Enforces non-withdrawable closed-loop store-credit constraints (zero top-up/payout inputs).
import { z } from "zod";

import { idempotencyKeySchema, positivePaiseSchema, uuidSchema } from "./common.schema";

/** Supported wallet passbook filter tabs. */
export const WALLET_FILTER_TABS = ["all", "credits", "spent"] as const;

export type WalletFilterTab = (typeof WALLET_FILTER_TABS)[number];

/** Query / action payload for loading a user's wallet passbook safely. */
export const walletPassbookFilterSchema = z.object({
  tab: z.enum(WALLET_FILTER_TABS).default("all"),
  limit: z.number().int().min(1).max(100).default(50),
});

export type WalletPassbookFilterInput = z.infer<typeof walletPassbookFilterSchema>;

/** Validated AAL2 admin payload issuing a capped goodwill promo credit to a customer. */
export const issueGoodwillCreditSchema = z.object({
  customerId: uuidSchema,
  amountPaise: positivePaiseSchema.max(
    1_000_000,
    "Goodwill credit cannot exceed hard upper safety ceiling."
  ),
  reason: z
    .string()
    .trim()
    .min(5, "Reason must be at least 5 characters.")
    .max(240, "Reason cannot exceed 240 characters."),
  orderId: uuidSchema.optional(),
  idempotencyKey: idempotencyKeySchema.optional(),
});

export type IssueGoodwillCreditInput = z.infer<typeof issueGoodwillCreditSchema>;
