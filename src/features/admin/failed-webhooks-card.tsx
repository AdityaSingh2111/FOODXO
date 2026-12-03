// src/features/admin/failed-webhooks-card.tsx
// Compact AAL2 admin dead-letter visibility card surfacing failed gateway webhook anomalies.
import { AlertTriangle } from "lucide-react";

import { Badge, Card, CardContent, CardHeader } from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils/ist-format";

import type { FailedWebhookEventView } from "./admin-ops.types";

export interface FailedWebhooksCardProps {
  readonly count: number;
  readonly events: readonly FailedWebhookEventView[];
}

/** Renders sanitized failed `webhook_events` summaries for rapid AAL2 admin inspection. */
export function FailedWebhooksCard({ count, events }: FailedWebhooksCardProps) {
  if (count === 0 && events.length === 0) {
    return null;
  }

  return (
    <Card className="border-error/40 bg-error-bg/25">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-2">
          <AlertTriangle aria-hidden="true" className="text-error size-5 shrink-0" />
          <h2 className="font-display text-text-primary text-base font-bold">
            Gateway Webhook Anomalies
          </h2>
        </div>
        <Badge variant="danger" className="tabular-nums">
          {String(count)} failed
        </Badge>
      </CardHeader>

      <CardContent className="space-y-2.5 text-sm">
        <p className="text-text-secondary text-xs">
          Failed webhook deliveries require review or verification via the 15-minute payment
          reconciliation cron. Payloads remain server-isolated.
        </p>

        <ul className="divide-border-subtle divide-y">
          {events.map((evt) => (
            <li
              key={evt.id}
              className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-text-primary truncate text-xs font-semibold">
                  {evt.provider} · {evt.eventType}
                </p>
                {evt.externalEventId ? (
                  <p className="text-text-tertiary truncate font-mono text-[11px]">
                    ID: {evt.externalEventId} · Attempts: {String(evt.attemptCount)}
                  </p>
                ) : null}
                {evt.errorMessage ? (
                  <p className="text-error text-xs break-words">{evt.errorMessage}</p>
                ) : null}
              </div>

              <span className="text-text-tertiary shrink-0 text-[11px]">
                {formatIstDateTime(evt.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

