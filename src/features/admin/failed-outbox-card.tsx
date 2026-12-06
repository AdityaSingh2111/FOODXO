// src/features/admin/failed-outbox-card.tsx
// Compact AAL2 admin dead-letter visibility card surfacing failed notification_outbox jobs (zero PII) with replay.
"use client";

import { BellOff, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge, Button, Card, CardContent, CardHeader, toast } from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { retryFailedOutboxItemAction } from "@/server/actions/admin-ops.actions";

import type { FailedOutboxItemView } from "./admin-ops.types";

export interface FailedOutboxCardProps {
  readonly count: number;
  readonly items: readonly FailedOutboxItemView[];
}

/** Displays sanitized dead-letter `notification_outbox` failures with one-click AAL2 replay. */
export function FailedOutboxCard({ count, items }: FailedOutboxCardProps) {
  const router = useRouter();
  const [retryingId, setRetryingId] = useState<string | null>(null);

  if (count === 0 && items.length === 0) {
    return null;
  }

  async function handleRetry(notificationId: string) {
    if (retryingId) return;
    setRetryingId(notificationId);
    try {
      const res = await retryFailedOutboxItemAction({ notificationId });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success("Notification queued for immediate retry.");
      router.refresh();
    } catch {
      toast.error("Unable to requeue notification right now.");
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <Card className="border-warning/45 bg-warning-bg/25">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-2">
          <BellOff aria-hidden="true" className="text-warning size-5 shrink-0" />
          <h2 className="font-display text-text-primary text-base font-bold">
            Dead-Letter Notification Alerts
          </h2>
        </div>
        <Badge variant="warning" className="tabular-nums">
          {String(count)} failed
        </Badge>
      </CardHeader>

      <CardContent className="space-y-2.5 text-sm">
        <p className="text-text-secondary text-xs">
          Notification jobs that exhausted retries are logged below without recipient PII for email
          provider diagnostics.
        </p>

        <ul className="divide-border-subtle divide-y">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-text-primary truncate text-xs font-semibold">
                  {item.channel.toUpperCase()} · {item.templateKey}
                </p>
                <p className="text-text-tertiary truncate font-mono text-[11px]">
                  Status: {item.status} · Attempts: {String(item.attempts)}
                </p>
                {item.errorMessage ? (
                  <p className="text-error text-xs break-words">{item.errorMessage}</p>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                <span className="text-text-tertiary text-[11px]">
                  {formatIstDateTime(item.createdAt)}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  isLoading={retryingId === item.id}
                  disabled={retryingId !== null && retryingId !== item.id}
                  aria-label={`Retry ${item.templateKey}`}
                  onClick={() => handleRetry(item.id)}
                >
                  <RotateCcw aria-hidden="true" className="size-3.5" />
                  <span>Retry</span>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
