// src/features/admin/admin-broadcast-history.tsx
// Campaign audit history list rendered beneath AdminBroadcastComposer on /admin/broadcasts.
"use client";

import { Badge, Card, CardContent, CardHeader, EmptyState } from "@/components/ui";

import type { BroadcastCampaignView } from "@/lib/domain/notifications.types";

export interface AdminBroadcastHistoryProps {
  readonly campaigns: readonly BroadcastCampaignView[];
}

function statusVariant(status: string): "success" | "danger" | "warning" | "neutral" {
  if (status === "sent") return "success";
  if (status === "failed") return "danger";
  if (status === "sending") return "warning";
  return "neutral";
}

/** Displays past AAL2 manual broadcast campaigns with audience metadata and sent counters. */
export function AdminBroadcastHistory({ campaigns }: AdminBroadcastHistoryProps) {
  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-text-primary text-lg leading-snug font-semibold tracking-tight">
          Recent Campaigns
        </h2>
      </CardHeader>
      <CardContent>
        {campaigns.length === 0 ? (
          <EmptyState
            title="No broadcasts sent yet"
            description="Completed admin announcements and direct outreach notices will appear here."
          />
        ) : (
          <ul className="divide-border-subtle divide-y">
            {campaigns.map((c) => (
              <li key={c.id} className="space-y-1.5 py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-text-primary text-sm font-semibold">{c.title}</p>
                  <Badge variant={statusVariant(c.status)}>{c.status}</Badge>
                </div>
                <p className="text-text-secondary text-sm leading-relaxed">{c.body}</p>
                <div className="text-text-tertiary flex flex-wrap items-center gap-3 text-xs">
                  <span>Audience: {c.audienceSegment}</span>
                  {c.audienceLocalityName ? <span>Locality: {c.audienceLocalityName}</span> : null}
                  <span className="tabular-nums">
                    Delivered: {String(c.sentCount)} / {String(c.targetCount)}
                  </span>
                  <span>
                    {new Date(c.sentAt ?? c.createdAt).toLocaleString("en-IN", {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "Asia/Kolkata",
                    })}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
