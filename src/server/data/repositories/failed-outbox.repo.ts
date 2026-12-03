// src/server/data/repositories/failed-outbox.repo.ts
// Non-PII queries exposing dead-letter and permanently failed notification_outbox jobs for AAL2 Ops.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface FailedOutboxSummaryRow {
  readonly id: string;
  readonly channel: string;
  readonly templateKey: string;
  readonly status: string;
  readonly attempts: number;
  readonly errorMessage: string | null;
  readonly createdAt: string;
}

function scrubPiiFromError(raw: string | null): string | null {
  if (!raw) return null;
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/(?:\+91[\s-]?)?[6-9]\d{9}/g, "[redacted-phone]")
    .slice(0, 220);
}

/** Lists count and top 5 permanently failed/dead-letter outbox alerts with recipient PII excluded. */
export async function listFailedOutboxNotificationsRepo(
  client: TypedSupabaseClient,
  limit = 5
): Promise<{
  readonly failedOutboxCount: number;
  readonly items: readonly FailedOutboxSummaryRow[];
}> {
  const [countRes, rowsRes] = await Promise.all([
    client
      .from("notification_outbox")
      .select("id", { count: "exact", head: true })
      .in("status", ["failed", "dead_letter"]),
    client
      .from("notification_outbox")
      .select("id, channel, template_key, status, attempts, last_error, created_at")
      .in("status", ["failed", "dead_letter"])
      .order("created_at", { ascending: false })
      .limit(limit),
  ]);

  if (countRes.error) {
    throw mapPostgresError(countRes.error, "Unable to count dead-letter notifications.");
  }
  if (rowsRes.error) {
    throw mapPostgresError(rowsRes.error, "Unable to load failed notification outbox items.");
  }

  return {
    failedOutboxCount: countRes.count ?? 0,
    items: (rowsRes.data ?? []).map((row) => ({
      id: row.id,
      channel: row.channel,
      templateKey: row.template_key,
      status: row.status,
      attempts: row.attempts,
      errorMessage: scrubPiiFromError(row.last_error),
      createdAt: row.created_at,
    })),
  };
}
