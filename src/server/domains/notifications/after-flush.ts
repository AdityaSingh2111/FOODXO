// src/server/domains/notifications/after-flush.ts
// Triggers best-effort Next.js after() background work (email outbox & Web Push) without blocking responses.
import "server-only";

import { after } from "next/server";

import { dispatchPendingNotifications } from "@/server/adapters/notifications/dispatcher";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Schedules any best-effort background task via Next.js `after()`, degrading harmlessly outside
 * request/Server Action scopes (e.g., direct unit tests).
 */
export function scheduleAfterTask(task: () => Promise<void>): void {
  try {
    after(async () => {
      try {
        await task();
      } catch {
        // Non-fatal: durable outbox retry and Realtime resync recover transient errors.
      }
    });
  } catch {
    // Expected outside Next.js request/action context.
  }
}

/** Schedules non-blocking outbox email flushing via `after()`. */
export function scheduleOutboxFlush(client?: TypedSupabaseClient): void {
  scheduleAfterTask(async () => {
    await dispatchPendingNotifications(10, client ? { client } : undefined);
  });
}
