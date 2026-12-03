// src/server/actions/partner.actions.ts
// Validated Server Actions for self-serve chef partner onboarding (rate-limited + Turnstile) and daily prep delivery.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { markChefSubscriptionMealDelivered } from "@/server/domains/kitchens/daily-prep.service";
import { submitCurrentUserChefApplication } from "@/server/domains/kitchens/partner-onboarding.service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";
import { extractClientIpFromHeaders, readRequestHeadersSafe } from "@/server/security/request-meta";
import { verifyTurnstileToken } from "@/server/security/turnstile";

import type { AppResult } from "@/lib/errors/app-error";
import type {
  MarkMealDeliveredRpcResult,
  UpsertChefApplicationRpcResult,
} from "@/server/data/repositories";

const PARTNER_APPLY_LIMIT = 10;
const PARTNER_APPLY_WINDOW_SECONDS = 900;

function extractTurnstileWrapper(input: unknown): {
  readonly payload: unknown;
  readonly turnstileToken: string | undefined;
  readonly isSubmit: boolean;
} {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const raw = input as Record<string, unknown>;
    const turnstileToken =
      typeof raw.turnstileToken === "string" ? raw.turnstileToken.trim() : undefined;
    const isSubmit = raw.submit !== false;
    const { turnstileToken: _ignored, ...rest } = raw;
    return { payload: rest, turnstileToken, isSubmit };
  }
  return { payload: input, turnstileToken: undefined, isSubmit: true };
}

/** Saves a draft or submits the caller's 4-step chef onboarding application. */
export async function submitChefApplicationAction(
  input: unknown
): Promise<AppResult<UpsertChefApplicationRpcResult>> {
  return runServerAction(async () => {
    const { payload, turnstileToken, isSubmit } = extractTurnstileWrapper(input);
    const reqHeaders = await readRequestHeadersSafe();
    const clientIp = extractClientIpFromHeaders(reqHeaders);

    await enforceActionRateLimit(
      {
        key: `partner:apply:${clientIp}`,
        limit: PARTNER_APPLY_LIMIT,
        windowSeconds: PARTNER_APPLY_WINDOW_SECONDS,
      },
      "Too many onboarding application requests. Please wait a few minutes and try again."
    );

    if (isSubmit) {
      await verifyTurnstileToken({
        token: turnstileToken,
        remoteIp: clientIp,
        expectedAction: "partner_apply",
      });
    }

    const result = await submitCurrentUserChefApplication(payload);
    revalidatePath(routes.public.partnerApply);
    revalidatePath(routes.chef.dashboard);
    return result;
  });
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
