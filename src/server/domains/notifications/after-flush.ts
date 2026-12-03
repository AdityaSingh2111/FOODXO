// src/server/domains/notifications/after-flush.ts
// Triggers best-effort Next.js after() outbox flushing outside the synchronous response path.
import "server-only";

import { after } from "next/server";

import { dispatchPendingNotifications } from "@/server/adapters/notifications/dispatcher";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Schedules a non-blocking outbox email flush using Next.js `after()`.
 * Falls back harmlessly when executed outside a request/Server Action lifecycle,
 * leaving durable `notification_outbox` rows to the 2-minute Cloudflare Worker cron.
 */
export function scheduleOutboxFlush(client?: TypedSupabaseClient): void {
  try {
    after(async () => {
      try {
        await dispatchPendingNotifications(10, client ? { client } : undefined);
      } catch {
        // Non-fatal: durable outbox retry handles transient provider failures.
      }
    });
  } catch {
    // Expected in non-request contexts (e.g., direct unit test runners).
  }
}
