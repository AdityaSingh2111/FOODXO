// src/features/admin/admin-broadcast-fields.tsx
// Target audience, locality/user selector, and message inputs for AdminBroadcastComposer.
"use client";

import { Checkbox, Input } from "@/components/ui";

import type { BroadcastAudienceSegment } from "@/lib/domain/notifications.types";

export const BROADCAST_SEGMENT_LABELS: Record<BroadcastAudienceSegment, string> = {
  all_opted_in: "All Marketing Opt-In Users",
  locality_customers: "Locality Customers (Marketing Opt-In)",
  active_subscribers: "Active Tiffin Subscribers",
  all_chefs: "All Approved Home Chefs (Ops Notice)",
  single_user: "Single User (UUID or Exact Email)",
};

const CONTROL_SELECT_CLASS =
  "border-border-control bg-surface text-text-primary focus-visible:outline-focus-ring min-h-[var(--control-hit-size)] w-full rounded-[var(--input-radius)] border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2";

export interface AdminBroadcastFieldsProps {
  readonly segment: BroadcastAudienceSegment;
  readonly onSegmentChange: (next: BroadcastAudienceSegment) => void;
  readonly localityId: string;
  readonly onLocalityChange: (next: string) => void;
  readonly localities: readonly {
    readonly id: string;
    readonly name: string;
    readonly isActive: boolean;
  }[];
  readonly singleTarget: string;
  readonly onSingleTargetChange: (next: string) => void;
  readonly operationalNotice: boolean;
  readonly onOperationalNoticeChange: (next: boolean) => void;
  readonly title: string;
  readonly onTitleChange: (next: string) => void;
  readonly body: string;
  readonly onBodyChange: (next: string) => void;
  readonly actionUrl: string;
  readonly onActionUrlChange: (next: string) => void;
  readonly confirmMass: boolean;
  readonly onConfirmMassChange: (next: boolean) => void;
}

/** Form field cluster for `AdminBroadcastComposer`. */
export function AdminBroadcastFields(props: AdminBroadcastFieldsProps) {
  const isMassSend = props.segment !== "single_user";

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="broadcast-segment" className="text-text-primary text-sm font-medium">
            Target Audience
          </label>
          <select
            id="broadcast-segment"
            value={props.segment}
            onChange={(e) => props.onSegmentChange(e.target.value as BroadcastAudienceSegment)}
            className={CONTROL_SELECT_CLASS}
          >
            {(Object.keys(BROADCAST_SEGMENT_LABELS) as BroadcastAudienceSegment[]).map((key) => (
              <option key={key} value={key}>
                {BROADCAST_SEGMENT_LABELS[key]}
              </option>
            ))}
          </select>
        </div>

        {props.segment === "locality_customers" ? (
          <div className="space-y-1.5">
            <label htmlFor="broadcast-locality" className="text-text-primary text-sm font-medium">
              Service Locality
            </label>
            <select
              id="broadcast-locality"
              value={props.localityId}
              onChange={(e) => props.onLocalityChange(e.target.value)}
              className={CONTROL_SELECT_CLASS}
            >
              {props.localities.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name} {!loc.isActive ? "(Paused)" : ""}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {props.segment === "single_user" ? (
          <div className="space-y-1.5">
            <label
              htmlFor="broadcast-single-user"
              className="text-text-primary text-sm font-medium"
            >
              User Email or UUID
            </label>
            <Input
              id="broadcast-single-user"
              value={props.singleTarget}
              onChange={(e) => props.onSingleTargetChange(e.target.value)}
              placeholder="customer@example.com or UUID"
              required
            />
          </div>
        ) : null}
      </div>

      {props.segment === "active_subscribers" ? (
        <label className="flex min-h-[var(--control-hit-size)] items-center gap-2.5 text-sm">
          <Checkbox
            checked={props.operationalNotice}
            onCheckedChange={(checked) => props.onOperationalNoticeChange(Boolean(checked))}
          />
          <span className="text-text-secondary">
            Operational service notice (include active subscribers without marketing opt-in)
          </span>
        </label>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="broadcast-title" className="text-text-primary text-sm font-medium">
          Notification Title
        </label>
        <Input
          id="broadcast-title"
          value={props.title}
          onChange={(e) => props.onTitleChange(e.target.value)}
          maxLength={160}
          placeholder="Sunday Lunch Window Extended in Your Area"
          required
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="broadcast-body" className="text-text-primary text-sm font-medium">
          Message
        </label>
        <textarea
          id="broadcast-body"
          value={props.body}
          onChange={(e) => props.onBodyChange(e.target.value)}
          maxLength={600}
          rows={3}
          required
          placeholder="Concise, helpful alert text for lock screen and notification bell..."
          className="border-border-control bg-surface text-text-primary focus-visible:outline-focus-ring w-full rounded-[var(--input-radius)] border p-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="broadcast-action-url" className="text-text-primary text-sm font-medium">
          Deep-Link Path (optional)
        </label>
        <Input
          id="broadcast-action-url"
          value={props.actionUrl}
          onChange={(e) => props.onActionUrlChange(e.target.value)}
          maxLength={250}
          placeholder="/kitchens"
        />
      </div>

      {isMassSend ? (
        <label className="border-border-subtle bg-surface-muted/50 flex min-h-[var(--control-hit-size)] items-center gap-2.5 rounded-[var(--radius-md)] border px-3 py-2 text-sm">
          <Checkbox
            checked={props.confirmMass}
            onCheckedChange={(checked) => props.onConfirmMassChange(Boolean(checked))}
          />
          <span className="text-text-primary font-medium">
            I verified the target segment, message copy, and want to notify this audience now.
          </span>
        </label>
      ) : null}
    </>
  );
}
