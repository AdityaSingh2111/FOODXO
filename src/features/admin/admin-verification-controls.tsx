// src/features/admin/admin-verification-controls.tsx
// Shared AAL2 verification checkboxes, quick rejection chips, notes textarea, and locked action buttons.
"use client";

import { useState } from "react";

import { Button, SubmitButton, Textarea } from "@/components/ui";
import { brandConfig } from "@/config/brand";

export const REJECTION_QUICK_CHIPS = [
  "Govt ID blurry",
  "Name/DOB mismatch",
  "Kitchen photo unclear",
  "FSSAI unreadable",
] as const;

export interface AdminVerificationDecisionPayload {
  readonly decision: "approved" | "changes_requested" | "rejected";
  readonly grantVerifiedBadge: boolean;
  readonly fssaiVerified: boolean;
  readonly approveKitchenPhoto: boolean;
  readonly note: string;
}

export interface AdminVerificationControlsProps {
  readonly cardId: string;
  readonly mode: "application" | "update";
  readonly hasCompletePii: boolean;
  readonly hasGovtId: boolean;
  readonly hasFssaiDoc: boolean;
  readonly isAlreadyVerified?: boolean | undefined;
  readonly isAlreadyFssaiVerified?: boolean | undefined;
  readonly showPhotoApprovalOption?: boolean | undefined;
  readonly defaultApproveKitchenPhoto?: boolean | undefined;
  readonly allowRequestChanges?: boolean | undefined;
  readonly approveButtonLabel: string;
  readonly isSubmitting: boolean;
  readonly onSubmitDecision: (payload: AdminVerificationDecisionPayload) => Promise<void>;
}

/** Shared Admin review checklist, 1-tap rejection reason chips, and locked decision controls. */
export function AdminVerificationControls({
  cardId,
  mode,
  hasCompletePii,
  hasGovtId,
  hasFssaiDoc,
  isAlreadyVerified = false,
  isAlreadyFssaiVerified = false,
  showPhotoApprovalOption = false,
  defaultApproveKitchenPhoto = false,
  allowRequestChanges = false,
  approveButtonLabel,
  isSubmitting,
  onSubmitDecision,
}: AdminVerificationControlsProps) {
  const [grantVerifiedBadge, setGrantVerifiedBadge] = useState<boolean>(
    hasCompletePii ? (mode === "update" && isAlreadyVerified ? true : hasGovtId) : false
  );
  const [fssaiVerified, setFssaiVerified] = useState<boolean>(
    hasFssaiDoc || isAlreadyFssaiVerified
  );
  const [approveKitchenPhoto, setApproveKitchenPhoto] = useState<boolean>(
    showPhotoApprovalOption && defaultApproveKitchenPhoto
  );
  const [note, setNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const badgeLabel =
    mode === "update" && isAlreadyVerified
      ? `Keep ${brandConfig.name} Verified Chef badge`
      : hasGovtId
        ? `Grant ${brandConfig.name} Verified Chef badge`
        : `Grant ${brandConfig.name} Verified Chef badge — Confirm Legal Name, Gender & DOB match Govt ID`;

  async function submitDecision(decision: "approved" | "changes_requested" | "rejected") {
    const trimmed = note.trim();
    if (decision !== "approved" && trimmed.length < 3) {
      setErrorMsg("Enter a clear feedback note (at least 3 characters) before submitting.");
      return;
    }
    setErrorMsg(null);
    await onSubmitDecision({
      decision,
      grantVerifiedBadge: decision === "approved" && hasCompletePii ? grantVerifiedBadge : false,
      fssaiVerified: decision === "approved" ? fssaiVerified : false,
      approveKitchenPhoto: decision === "approved" ? approveKitchenPhoto : false,
      note: trimmed,
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submitDecision("approved");
      }}
      className="border-border-subtle space-y-3 border-t pt-3.5"
    >
      <div className="space-y-1.5">
        <label
          htmlFor={`verify-badge-${cardId}`}
          className="border-border-subtle bg-surface flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-[var(--radius-sm)] border px-3 py-2 text-xs"
        >
          <input
            id={`verify-badge-${cardId}`}
            type="checkbox"
            disabled={!hasCompletePii || isSubmitting}
            checked={hasCompletePii ? grantVerifiedBadge : false}
            onChange={(e) => setGrantVerifiedBadge(e.target.checked)}
            className="accent-brand mt-0.5 size-4 shrink-0"
          />
          <span className="space-y-0.5">
            <span className="text-text-primary block font-medium">{badgeLabel}</span>
            {!hasCompletePii ? (
              <span className="text-text-secondary block">
                Complete personal details required to grant Verified Chef badge
              </span>
            ) : null}
          </span>
        </label>

        <label
          htmlFor={`verify-fssai-${cardId}`}
          className="border-border-subtle bg-surface flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] border px-3 py-2 text-xs"
        >
          <input
            id={`verify-fssai-${cardId}`}
            type="checkbox"
            disabled={isSubmitting}
            checked={fssaiVerified}
            onChange={(e) => setFssaiVerified(e.target.checked)}
            className="accent-brand size-4 shrink-0"
          />
          <span className="text-text-primary font-medium">Mark FSSAI document verified</span>
        </label>

        {showPhotoApprovalOption ? (
          <label
            htmlFor={`verify-photo-${cardId}`}
            className="border-border-subtle bg-surface flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] border px-3 py-2 text-xs"
          >
            <input
              id={`verify-photo-${cardId}`}
              type="checkbox"
              disabled={isSubmitting}
              checked={approveKitchenPhoto}
              onChange={(e) => setApproveKitchenPhoto(e.target.checked)}
              className="accent-brand size-4 shrink-0"
            />
            <span className="text-text-primary font-medium">
              Approve &amp; publish sanitized kitchen photo to storefront
            </span>
          </label>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={`kyc-note-${cardId}`} className="text-text-primary text-xs font-medium">
            Reviewer feedback note (required to Reject
            {allowRequestChanges ? " or Request Changes" : ""})
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick rejection reasons">
          {REJECTION_QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setNote(chip);
                setErrorMsg(null);
              }}
              className="border-border-control bg-surface text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring min-h-[44px] rounded-[var(--badge-radius)] border px-3 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {chip}
            </button>
          ))}
        </div>
        <Textarea
          id={`kyc-note-${cardId}`}
          rows={2}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setErrorMsg(null);
          }}
          placeholder="Add approval notes or clear rejection feedback for the chef"
        />
      </div>

      {errorMsg ? (
        <p role="alert" className="text-error text-xs font-medium">
          {errorMsg}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <SubmitButton size="md" isLoading={isSubmitting} disabled={isSubmitting}>
          {approveButtonLabel}
        </SubmitButton>
        {allowRequestChanges ? (
          <Button
            type="button"
            variant="outline"
            size="md"
            disabled={isSubmitting}
            onClick={() => void submitDecision("changes_requested")}
          >
            Request Changes
          </Button>
        ) : null}
        <Button
          type="button"
          variant="destructive"
          size="md"
          disabled={isSubmitting}
          onClick={() => void submitDecision("rejected")}
        >
          Reject
        </Button>
      </div>
    </form>
  );
}
