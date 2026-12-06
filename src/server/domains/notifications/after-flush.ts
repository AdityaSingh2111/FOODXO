// src/server/domains/notifications/after-flush.ts
// Triggers best-effort Next.js after() background work while preventing nested after() calls via AsyncLocalStorage.
import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import { after } from "next/server";

import { dispatchPendingNotifications } from "@/server/adapters/notifications/dispatcher";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const activeAfterQueueStorage = new AsyncLocalStorage<Array<() => Promise<void>>>();

async function runWithNestedQueue(task: () => Promise<void>): Promise<void> {
  const nestedQueue: Array<() => Promise<void>> = [];
  await activeAfterQueueStorage.run(nestedQueue, async () => {
    try {
      await task();
    } catch {
      // Non-fatal: durable outbox retry and Realtime resync recover transient errors.
    }
    while (nestedQueue.length > 0) {
      const next = nestedQueue.shift();
      if (!next) continue;
      try {
        await next();
      } catch {
        // Non-fatal: durable outbox retry recovers transient errors.
      }
    }
  });
}

/**
 * Schedules a best-effort background task via Next.js `after()`.
 * If invoked inside an active `scheduleAfterTask` callback, queues onto the active run
 * instead of nesting `after()` inside `after()`, degrading harmlessly outside request scope.
 */
export function scheduleAfterTask(task: () => Promise<void>): void {
  const activeQueue = activeAfterQueueStorage.getStore();
  if (activeQueue) {
    activeQueue.push(task);
    return;
  }

  try {
    after(() => runWithNestedQueue(task));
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
