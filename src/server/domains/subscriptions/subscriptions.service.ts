// src/server/domains/subscriptions/subscriptions.service.ts
// Domain workflows for tiffin plans, customer subscriptions, upfront UTR capture, admin approval, and meal skips.
import "server-only";

import { z } from "zod";

import { DEFAULT_TIFFIN_WEEKLY_MENU, mapTiffinPlanRow } from "@/lib/domain/tiffin-plan";
import { AppError } from "@/lib/errors/app-error";
import {
  createSubscriptionSchema,
  submitSubscriptionUtrSchema,
  toggleMealSkipSchema,
  verifySubscriptionPaymentSchema,
  weeklyMenuSchema,
} from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  createTiffinSubscriptionRpc,
  getSubscriptionDetailById,
  listActiveTiffinPlansByKitchen,
  listPendingSubscriptionPayments,
  listSubscriptionsByCustomer,
  submitSubscriptionUtrRpc,
  toggleSubscriptionMealSkipRpc,
  verifySubscriptionPaymentRpc,
  withServerIdempotency,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { getPublicManualUpiInstructions } from "@/server/domains/operations/operations.service";
import {
  notifySubscriptionMealSkipToggled,
  notifySubscriptionPaymentDecision,
  notifySubscriptionUtrSubmitted,
} from "@/server/domains/subscriptions/subscription-notifications";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { TiffinPlanView } from "@/lib/domain/tiffin-plan";
import type { WeeklyMenu } from "@/lib/validation";
import type {
  CreateSubscriptionRpcResult,
  PendingAdminSubscriptionRow,
  SubmitSubscriptionUtrRpcResult,
  SubscriptionDetailRow,
  SubscriptionListRow,
  ToggleMealSkipRpcResult,
  VerifySubscriptionPaymentRpcResult,
} from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type { TiffinPlanView };

const FALLBACK_MENU = DEFAULT_TIFFIN_WEEKLY_MENU;

/** Lists active tiffin plans for a storefront kitchen page with parsed Mon-Sat menu schedules. */
export async function listKitchenTiffinPlans(
  kitchenId: string,
  client?: TypedSupabaseClient
): Promise<TiffinPlanView[]> {
  const validKitchenId = z.string().uuid().parse(kitchenId);
  const db = client ?? (await createServerSupabaseClient());
  const rows = await listActiveTiffinPlansByKitchen(db, validKitchenId);
  return rows.map(mapTiffinPlanRow);
}

/** Creates an awaiting-payment tiffin subscription with Mon-Sat meal schedule for the active user. */
export async function createCustomerSubscription(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<CreateSubscriptionRpcResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `subscriptions:create:user:${actor.userId}`, limit: 10, windowSeconds: 300 },
    "Too many subscription attempts. Please wait a minute and try again."
  );
  const parsed = createSubscriptionSchema.parse(input);

  if (parsed.idempotencyKey) {
    return withServerIdempotency(
      parsed.idempotencyKey,
      actor.userId,
      () => createTiffinSubscriptionRpc(db, parsed),
      { client: db, operation: "subscriptions.create" }
    );
  }

  return createTiffinSubscriptionRpc(db, parsed);
}

/** Lists all tiffin subscriptions owned by the authenticated caller. */
export async function listCustomerSubscriptionsForCurrentUser(
  client?: TypedSupabaseClient
): Promise<SubscriptionListRow[]> {
  const db = client ?? (await createServerSupabaseClient());
  const auth = await authorize({ client: db });
  return listSubscriptionsByCustomer(db, auth.userId);
}

/** Fetches an authorised subscription detail view along with merchant UPI instructions. */
export async function getCustomerSubscriptionDetail(
  subscriptionId: string,
  client?: TypedSupabaseClient
): Promise<{
  readonly subscription: SubscriptionDetailRow;
  readonly weeklyMenu: WeeklyMenu;
  readonly upiInstructions: Awaited<ReturnType<typeof getPublicManualUpiInstructions>>;
}> {
  const db = client ?? (await createServerSupabaseClient());
  const auth = await authorize({ client: db });
  const validId = z.string().uuid("Invalid subscription identifier.").parse(subscriptionId);

  const [detail, upiInstructions] = await Promise.all([
    getSubscriptionDetailById(db, validId),
    getPublicManualUpiInstructions(db),
  ]);

  if (!detail || detail.customer_id !== auth.userId) {
    throw new AppError("NOT_FOUND", "Subscription not found.");
  }

  const parsedMenu = weeklyMenuSchema.safeParse(detail.tiffin_plans?.weekly_menu);
  return {
    subscription: detail,
    weeklyMenu: parsedMenu.success ? parsedMenu.data : FALLBACK_MENU,
    upiInstructions,
  };
}

/** Records a customer's 12-digit UTR for upfront tiffin subscription payment verification. */
export async function submitCustomerSubscriptionUtr(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<SubmitSubscriptionUtrRpcResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `subscriptions:utr:user:${actor.userId}`, limit: 10, windowSeconds: 300 },
    "Too many UTR submissions. Please wait a few minutes before retrying."
  );
  const parsed = submitSubscriptionUtrSchema.parse(input);
  const result = parsed.idempotencyKey
    ? await withServerIdempotency(
        parsed.idempotencyKey,
        actor.userId,
        () => submitSubscriptionUtrRpc(db, parsed),
        { client: db, operation: "subscriptions.submit_utr" }
      )
    : await submitSubscriptionUtrRpc(db, parsed);
  await notifySubscriptionUtrSubmitted(actor.userId, result);
  return result;
}

/** Toggles a scheduled or skipped meal day before IST cut-off with Mon-Sat rollover. */
export async function toggleCustomerMealSkip(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<ToggleMealSkipRpcResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ client: db });
  const parsed = toggleMealSkipSchema.parse(input);
  const result = await toggleSubscriptionMealSkipRpc(db, parsed.mealDayId);
  await notifySubscriptionMealSkipToggled(result);
  return result;
}

/** Lists pending `payment_submitted` tiffin subscriptions for `aal2` admin verification. */
export async function listSubmittedSubscriptionsForAdmin(
  client?: TypedSupabaseClient
): Promise<PendingAdminSubscriptionRow[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });
  return listPendingSubscriptionPayments(db);
}

/** Approves or rejects a submitted subscription UPI UTR entry as an `aal2` admin. */
export async function verifySubscriptionPaymentAsAdmin(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<VerifySubscriptionPaymentRpcResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });
  const parsed = verifySubscriptionPaymentSchema.parse(input);
  const result = await verifySubscriptionPaymentRpc(db, parsed);
  await notifySubscriptionPaymentDecision(result, parsed.approve, parsed.note);
  return result;
}
