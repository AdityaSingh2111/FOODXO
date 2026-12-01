// src/features/partner/kyc-status-tracker.tsx
// Live KYC approval tracker showing Submitted -> Under Review -> Approved stages and feedback notes.
"use client";

import { CheckCircle2, ChefHat, Clock, ShieldAlert } from "lucide-react";
import Link from "next/link";

import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { routes } from "@/config/routes";

import { APPLICATION_STATUS_META } from "./types";

import type { ChefApplicationView } from "./types";

export interface KycStatusTrackerProps {
  readonly application: ChefApplicationView;
  readonly onEditResubmit: () => void;
}

/** Displays a 3-stage onboarding KYC approval progress tracker and actionable next controls. */
export function KycStatusTracker({ application, onEditResubmit }: KycStatusTrackerProps) {
  const statusMeta = APPLICATION_STATUS_META[application.status];
  const isApproved = application.status === "approved";
  const isRejected = application.status === "rejected";
  const needsChanges = application.status === "changes_requested";

  const stages = [
    {
      label: "Submitted",
      done: true,
      active: false,
    },
    {
      label: "Under Review",
      done: isApproved || isRejected,
      active: application.status === "submitted" || needsChanges,
    },
    {
      label: isRejected ? "Not Approved" : "Approved",
      done: isApproved,
      active: isApproved,
    },
  ] as const;

  return (
    <Card>
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-xl">{application.kitchenName}</CardTitle>
          <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
        </div>
        <p className="text-text-secondary text-sm">
          FSSAI <span className="font-mono font-semibold">{application.fssaiNumber}</span>
          {application.localityName ? ` · ${application.localityName}` : ""} ·{" "}
          {application.deliveryRadiusKm} km delivery radius
        </p>
      </CardHeader>

      <CardContent className="space-y-5">
        <ol
          aria-label="Application review progress"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          {stages.map((stage, idx) => (
            <li
              key={stage.label}
              className={`flex items-center gap-2.5 rounded-[var(--radius-md)] border p-3 text-sm font-medium ${
                stage.done
                  ? "border-success/30 bg-success-bg text-success"
                  : stage.active
                    ? "border-primary bg-primary-subtle text-primary"
                    : "border-border-subtle bg-surface-muted text-text-secondary"
              }`}
            >
              {stage.done ? (
                <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
              ) : (
                <Clock aria-hidden="true" className="size-4 shrink-0" />
              )}
              <span>
                {idx + 1}. {stage.label}
              </span>
            </li>
          ))}
        </ol>

        {application.adminNote ? (
          <div
            role="alert"
            className="border-warning/40 bg-warning-bg flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3.5 text-sm"
          >
            <ShieldAlert aria-hidden="true" className="text-warning mt-0.5 size-4 shrink-0" />
            <div className="space-y-0.5">
              <p className="text-text-primary font-semibold">Reviewer feedback</p>
              <p className="text-text-secondary text-xs leading-relaxed">{application.adminNote}</p>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          {isApproved ? (
            <Button asChild size="md">
              <Link href={routes.chef.dashboard}>
                <ChefHat aria-hidden="true" className="size-4" />
                <span>Open Chef Portal</span>
              </Link>
            </Button>
          ) : needsChanges ? (
            <Button type="button" size="md" onClick={onEditResubmit}>
              Edit &amp; Resubmit
            </Button>
          ) : isRejected ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-text-secondary text-sm">
                This application was not approved and cannot be resubmitted from this account.
              </p>
              <Button asChild variant="outline" size="md">
                <Link href={routes.public.support}>Contact Support</Link>
              </Button>
            </div>
          ) : (
            <p className="text-text-secondary text-sm">
              Our operations team reviews FSSAI details and KYC uploads within 24–48 hours.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
