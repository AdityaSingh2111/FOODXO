// src/features/admin/admin-broadcast-composer.tsx
// AAL2 Admin broadcast form with audience estimator, mass-send confirmation guard, and 48px primary CTA.
"use client";

import { Megaphone, Send, Users } from "lucide-react";
import { useState } from "react";

import { Badge, Button, Card, CardContent, CardHeader, toast } from "@/components/ui";
import { AdminBroadcastFields } from "@/features/admin/admin-broadcast-fields";
import {
  previewBroadcastAudienceAction,
  sendAdminBroadcastAction,
} from "@/server/actions/broadcasts.actions";

import type { BroadcastAudienceSegment } from "@/lib/domain/notifications.types";

export interface AdminBroadcastComposerProps {
  readonly localities: readonly {
    readonly id: string;
    readonly name: string;
    readonly isActive: boolean;
  }[];
  readonly onCampaignSent?: (() => void) | undefined;
}

/** Manual admin broadcast composer enforcing audience preview and explicit mass-send confirmation. */
export function AdminBroadcastComposer({
  localities,
  onCampaignSent,
}: AdminBroadcastComposerProps) {
  const [segment, setSegment] = useState<BroadcastAudienceSegment>("all_opted_in");
  const [localityId, setLocalityId] = useState(localities[0]?.id ?? "");
  const [singleTarget, setSingleTarget] = useState("");
  const [operationalNotice, setOperationalNotice] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [actionUrl, setActionUrl] = useState("");
  const [confirmMass, setConfirmMass] = useState(false);
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const isMassSend = segment !== "single_user";

  async function handlePreview() {
    setIsPreviewing(true);
    try {
      const res = await previewBroadcastAudienceAction({
        audienceSegment: segment,
        ...(segment === "locality_customers" ? { audienceLocalityId: localityId } : {}),
        ...(segment === "single_user" ? { singleUserTarget: singleTarget } : {}),
        ...(segment === "active_subscribers" ? { operationalNotice } : {}),
      });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      setPreviewCount(res.data.targetCount);
    } finally {
      setIsPreviewing(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSending(true);
    try {
      const res = await sendAdminBroadcastAction({
        audienceSegment: segment,
        ...(segment === "locality_customers" ? { audienceLocalityId: localityId } : {}),
        ...(segment === "single_user" ? { singleUserTarget: singleTarget } : {}),
        ...(segment === "active_subscribers" ? { operationalNotice } : {}),
        title,
        body,
        ...(actionUrl.trim() ? { actionUrl: actionUrl.trim() } : {}),
        confirmMassSend: !isMassSend || confirmMass,
      });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(
        `Broadcast sent to ${String(res.data.sentCount)} of ${String(res.data.targetCount)} recipient(s).`
      );
      setTitle("");
      setBody("");
      setActionUrl("");
      setConfirmMass(false);
      setPreviewCount(null);
      onCampaignSent?.();
    } finally {
      setIsSending(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Megaphone aria-hidden="true" className="text-primary size-5" />
          <h2 className="font-display text-text-primary text-lg leading-snug font-semibold tracking-tight">
            Compose Broadcast
          </h2>
        </div>
        <Badge variant="accent">15m Mass Cooldown</Badge>
      </CardHeader>

      <CardContent>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <AdminBroadcastFields
            segment={segment}
            onSegmentChange={(next) => {
              setSegment(next);
              setPreviewCount(null);
              setConfirmMass(false);
            }}
            localityId={localityId}
            onLocalityChange={(next) => {
              setLocalityId(next);
              setPreviewCount(null);
            }}
            localities={localities}
            singleTarget={singleTarget}
            onSingleTargetChange={(next) => {
              setSingleTarget(next);
              setPreviewCount(null);
            }}
            operationalNotice={operationalNotice}
            onOperationalNoticeChange={(next) => {
              setOperationalNotice(next);
              setPreviewCount(null);
            }}
            title={title}
            onTitleChange={setTitle}
            body={body}
            onBodyChange={setBody}
            actionUrl={actionUrl}
            onActionUrlChange={setActionUrl}
            confirmMass={confirmMass}
            onConfirmMassChange={setConfirmMass}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={isPreviewing || isSending}
                onClick={() => void handlePreview()}
              >
                <Users aria-hidden="true" className="size-4" />
                <span>{isPreviewing ? "Counting…" : "Preview Audience"}</span>
              </Button>
              {previewCount !== null ? (
                <Badge variant="info" className="tabular-nums">
                  {String(previewCount)} eligible recipient(s)
                </Badge>
              ) : null}
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="min-h-[48px]"
              isLoading={isSending}
              disabled={isSending || (isMassSend && !confirmMass)}
            >
              <Send aria-hidden="true" className="size-4" />
              <span>Send Broadcast</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
