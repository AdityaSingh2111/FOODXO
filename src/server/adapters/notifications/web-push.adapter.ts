// src/server/adapters/notifications/web-push.adapter.ts
// Lazy VAPID Web Push delivery adapter classifying 404/410 stale endpoints cleanly.
import "server-only";

import { sendNotification, setVapidDetails } from "web-push";

import { brandConfig } from "@/config/brand";
import { getServerEnv } from "@/config/env.server";
import { sanitizeInternalActionUrl } from "@/lib/domain/notifications.types";

export interface WebPushSubscriptionRecord {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

export interface WebPushMessagePayload {
  readonly title: string;
  readonly body: string;
  readonly actionUrl?: string | null | undefined;
  readonly tag?: string | undefined;
  readonly urgent?: boolean | undefined;
}

export interface WebPushDeliveryResult {
  readonly delivered: boolean;
  readonly expired: boolean;
  readonly statusCode?: number | undefined;
  readonly error?: string | undefined;
}

let lastConfiguredSignature: string | null = null;

function resolveVapidConfig(): {
  readonly subject: string;
  readonly publicKey: string;
  readonly privateKey: string;
} | null {
  const env = getServerEnv();
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) {
    return null;
  }

  const subject = env.VAPID_SUBJECT?.trim() || `mailto:${brandConfig.contact.supportEmail}`;
  const signature = `${subject}|${publicKey}|${privateKey}`;
  if (signature !== lastConfiguredSignature) {
    setVapidDetails(subject, publicKey, privateKey);
    lastConfiguredSignature = signature;
  }

  return { subject, publicKey, privateKey };
}

/** Returns whether valid VAPID public/private keys are configured for server push delivery. */
export function isVapidPushConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.VAPID_PUBLIC_KEY?.trim() && env.VAPID_PRIVATE_KEY?.trim());
}

function readPushErrorStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const code = (error as { readonly statusCode?: unknown }).statusCode;
    return typeof code === "number" ? code : undefined;
  }
  return undefined;
}

/**
 * Encrypts and delivers a single Web Push payload via `web-push`, tagging HTTP 404/410
 * endpoints as `expired: true` so the repository immediately deactivates dead devices.
 */
export async function sendWebPushToSubscription(
  subscription: WebPushSubscriptionRecord,
  payload: WebPushMessagePayload
): Promise<WebPushDeliveryResult> {
  const vapid = resolveVapidConfig();
  if (!vapid) {
    return { delivered: false, expired: false, error: "VAPID credentials are not configured." };
  }

  try {
    const parsedEndpoint = new URL(subscription.endpoint);
    if (parsedEndpoint.protocol !== "https:") {
      return { delivered: false, expired: true, error: "Push endpoint must use HTTPS." };
    }
  } catch {
    return { delivered: false, expired: true, error: "Invalid push endpoint URL." };
  }

  const safeActionUrl = sanitizeInternalActionUrl(payload.actionUrl) ?? "/notifications";
  const bodyJson = JSON.stringify({
    title: payload.title.trim().slice(0, 160),
    body: payload.body.trim().slice(0, 600),
    actionUrl: safeActionUrl,
    tag: payload.tag?.slice(0, 64),
    urgent: Boolean(payload.urgent),
  });

  try {
    const res = await sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      bodyJson,
      {
        TTL: 3600,
        urgency: payload.urgent ? "high" : "normal",
        vapidDetails: vapid,
      }
    );
    return { delivered: true, expired: false, statusCode: res.statusCode };
  } catch (error: unknown) {
    const statusCode = readPushErrorStatus(error);
    const expired = statusCode === 404 || statusCode === 410;
    const message = error instanceof Error ? error.message.slice(0, 200) : "Web push failed.";
    return { delivered: false, expired, statusCode, error: message };
  }
}
