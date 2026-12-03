// src/features/settings/dpdp-privacy-card.tsx
// DPDP Act 2023 personal-data JSON download & explicit confirmation account-deletion workflow.
"use client";

import { Download, ShieldAlert, Trash2 } from "lucide-react";
import { useState } from "react";

import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  ResponsiveModal,
  toast,
} from "@/components/ui";
import { routes } from "@/config/routes";
import {
  cancelAccountDeletionAction,
  requestAccountDeletionAction,
} from "@/server/actions/settings.actions";

export interface DpdpPrivacyCardProps {
  readonly deletionRequestedAt: string | null;
}

/** Renders DPDP personal data export download and verified self-serve deletion controls. */
export function DpdpPrivacyCard({ deletionRequestedAt: initialRequestedAt }: DpdpPrivacyCardProps) {
  const [requestedAt, setRequestedAt] = useState<string | null>(initialRequestedAt);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleRequestDeletion(event: React.FormEvent) {
    event.preventDefault();
    if (confirmText.trim() !== "DELETE") {
      setErrorMsg('Type "DELETE" exactly to confirm your account deletion request.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await requestAccountDeletionAction({
        confirmation: "DELETE",
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setRequestedAt(res.data.deletionRequestedAt);
      setModalOpen(false);
      setConfirmText("");
      setReason("");
      toast.success("Account deletion request recorded.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCancelDeletion() {
    setIsSubmitting(true);
    try {
      const res = await cancelAccountDeletionAction();
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      setRequestedAt(null);
      toast.success("Account deletion request withdrawn.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2.5">
        <ShieldAlert aria-hidden="true" className="text-primary size-5 shrink-0" />
        <h2 className="font-display text-text-primary text-lg leading-snug font-semibold tracking-tight">
          Privacy &amp; Data Rights (DPDP Act 2023)
        </h2>
      </CardHeader>

      <CardContent className="space-y-4">
        <p className="text-text-secondary text-sm leading-relaxed">
          Download a portable JSON archive of your profile, delivery addresses, orders, tiffin
          subscriptions, and notifications, or submit an account deletion request.
        </p>

        {requestedAt ? (
          <div className="border-warning/35 bg-warning-bg space-y-2.5 rounded-[var(--radius-lg)] border p-3.5">
            <p className="text-warning text-sm font-semibold">
              Account deletion request scheduled (submitted{" "}
              {new Date(requestedAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}).
            </p>
            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={isSubmitting}
              onClick={() => void handleCancelDeletion()}
            >
              Cancel Deletion Request
            </Button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button asChild variant="outline" size="md">
            <a href={routes.api.accountExport} download="account-data-export.json">
              <Download aria-hidden="true" className="size-4" />
              <span>Download My Data (JSON)</span>
            </a>
          </Button>

          {!requestedAt ? (
            <Button
              type="button"
              variant="ghost"
              size="md"
              className="text-error hover:bg-error-bg"
              onClick={() => setModalOpen(true)}
            >
              <Trash2 aria-hidden="true" className="size-4" />
              <span>Request Account Deletion</span>
            </Button>
          ) : null}
        </div>
      </CardContent>

      <ResponsiveModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title="Request Account Deletion"
        description="Active orders and tiffin subscriptions must be completed or cancelled first."
      >
        <form onSubmit={(e) => void handleRequestDeletion(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="dpdp-reason" className="text-text-primary text-sm font-medium">
              Reason (optional)
            </label>
            <Input
              id="dpdp-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              placeholder="Help us improve (optional)"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="dpdp-confirm" className="text-text-primary text-sm font-medium">
              Type DELETE to confirm
            </label>
            <Input
              id="dpdp-confirm"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              required
            />
          </div>

          {errorMsg ? (
            <p role="alert" className="text-error text-sm font-medium">
              {errorMsg}
            </p>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" size="md" onClick={() => setModalOpen(false)}>
              Keep Account
            </Button>
            <Button
              type="submit"
              variant="destructive"
              size="md"
              isLoading={isSubmitting}
              disabled={isSubmitting}
            >
              Submit Deletion Request
            </Button>
          </div>
        </form>
      </ResponsiveModal>
    </Card>
  );
}
