// src/features/admin/failed-outbox-card.tsx
// Compact AAL2 admin dead-letter visibility card surfacing failed notification_outbox jobs (zero PII).
import { BellOff } from "lucide-react";

import { Badge, Card, CardContent, CardHeader } from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils/ist-format";

import type { FailedOutboxItemView } from "./admin-ops.types";

export interface FailedOutboxCardProps {
  readonly count: number;
  readonly items: readonly FailedOutboxItemView[];
}

/** Displays sanitized dead-letter `notification_outbox` failures without recipient PII. */
export function FailedOutboxCard({ count, items }: FailedOutboxCardProps) {
  if (count === 0 && items.length === 0) {
    return null;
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
              className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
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

              <span className="text-text-tertiary shrink-0 text-[11px]">
                {formatIstDateTime(item.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
