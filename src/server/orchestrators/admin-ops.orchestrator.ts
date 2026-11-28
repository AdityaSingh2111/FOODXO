// src/server/orchestrators/admin-ops.orchestrator.ts
// Cross-domain admin operations aggregator loading verification and refund queues under aal2 MFA.
import "server-only";

import { authorize } from "@/server/auth/authorize";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { listPendingManualUpiPaymentsForAdmin } from "@/server/domains/payments/payments.service";
import { listPendingManualRefundsForAdmin } from "@/server/domains/payments/refunds.service";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface AdminVerificationOverview {
  readonly pendingPayments: Tables<"payments">[];
  readonly pendingRefunds: Tables<"refunds">[];
}

/**
 * Fetches pending manual UPI UTR submissions and pending manual refunds in one `aal2` payload.
 */
export async function getAdminVerificationOverview(
  client?: TypedSupabaseClient
): Promise<AdminVerificationOverview> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });

  const [pendingPayments, pendingRefunds] = await Promise.all([
    listPendingManualUpiPaymentsForAdmin(db),
    listPendingManualRefundsForAdmin(db),
  ]);

  return {
    pendingPayments,
    pendingRefunds,
  };
}
