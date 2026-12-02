// src/features/chef/chef-profile-editor.tsx
// Unified self-serve /chef/profile verification editor for private PII, KYC docs, and workspace photos.
"use client";

import { AlertTriangle, Clock, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { VerifiedChefBadge } from "@/components/patterns";
import { Badge, Button, PendingActionLink, SubmitButton, toast } from "@/components/ui";
import { routes } from "@/config/routes";
import { PartnerPersonalFields } from "@/features/partner/partner-personal-fields";
import { submitChefVerificationUpdateAction } from "@/server/actions/chef-profile.actions";

import { ChefDocUploadPanel } from "./chef-doc-upload-panel";
import {
  buildChefProfileBaseline,
  buildChefProfileUpdatePayload,
  listPendingProfileItems,
} from "./chef-profile-helpers";

import type { ChefDocKeysPatch } from "./chef-doc-upload-panel";
import type {
  PartnerPersonalDetailsValue,
  PartnerStep1FieldErrors,
} from "@/features/partner/partner-wizard-helpers";
import type { ChefVerificationStateResponse } from "@/lib/domain/chef-verification.types";

export interface ChefProfileEditorProps {
  readonly initialState: ChefVerificationStateResponse;
  readonly storageAvailable: boolean;
}

/** Renders editable private identity fields, document slots, status alerts, and submission controls. */
export function ChefProfileEditor({ initialState, storageAvailable }: ChefProfileEditorProps) {
  const router = useRouter();
  const [localPending, setLocalPending] = useState(initialState.pendingRequest);
  const pendingRequest = initialState.pendingRequest ?? localPending;
  const activeState = useMemo(
    () => ({ ...initialState, pendingRequest }),
    [initialState, pendingRequest]
  );
  const baseline = useMemo(() => buildChefProfileBaseline(activeState), [activeState]);

  const [personal, setPersonal] = useState<PartnerPersonalDetailsValue>(baseline);
  const [fieldErrors, setFieldErrors] = useState<PartnerStep1FieldErrors>({});
  const [uploadedKeys, setUploadedKeys] = useState<ChefDocKeysPatch>({});
  const [publishPhoto, setPublishPhoto] = useState(pendingRequest?.publishKitchenPhoto ?? true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const pendingItems = listPendingProfileItems(pendingRequest);

  function handlePersonalChange(field: keyof PartnerPersonalDetailsValue, value: string) {
    setFormError(null);
    setPersonal((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const { errors, hasChanges, payload } = buildChefProfileUpdatePayload({
      personal,
      baseline,
      uploadedKeys,
      publishKitchenPhoto: publishPhoto,
    });

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please resolve the highlighted personal detail fields before submitting.");
      return;
    }

    if (!hasChanges) {
      setFormError("Make at least one change or upload a new document before submitting.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitChefVerificationUpdateAction(payload);
      if (!res.ok) {
        setFormError(res.error.message);
        toast.error(res.error.message);
        return;
      }
      setLocalPending(res.data);
      setUploadedKeys({});
      toast.success("Updates submitted for Admin verification.");
      router.refresh();
    } catch {
      const msg = "Unable to submit verification updates right now. Please try again.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="md" className="min-h-[44px] px-2">
          <PendingActionLink href={routes.chef.dashboard}>← Back to Overview</PendingActionLink>
        </Button>
        {activeState.kitchen.isVerifiedChef ? <VerifiedChefBadge size="md" /> : null}
      </div>

      <header className="space-y-1">
        <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
          Profile, Docs &amp; Verification
        </h1>
        <p className="text-text-secondary text-sm">
          Manage private identity details, KYC documents, and storefront kitchen photos for{" "}
          <strong className="text-text-primary font-semibold">
            {activeState.kitchen.displayName}
          </strong>
          .
        </p>
      </header>

      {pendingRequest ? (
        <div
          role="status"
          className="border-warning/40 bg-warning-bg flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3.5 text-sm"
        >
          <Clock aria-hidden="true" className="text-warning mt-0.5 size-4 shrink-0" />
          <div className="space-y-1">
            <Badge variant="warning">Pending Admin Review</Badge>
            <p className="text-text-primary text-xs leading-relaxed">
              Queued for verification:{" "}
              <strong>
                {pendingItems.length > 0 ? pendingItems.join(", ") : "Profile updates"}
              </strong>
              . Submitting edits below updates your pending request.
            </p>
          </div>
        </div>
      ) : null}

      {activeState.latestRejectedRequest && !pendingRequest ? (
        <div
          role="alert"
          className="border-error/40 bg-error-bg flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3.5 text-sm"
        >
          <AlertTriangle aria-hidden="true" className="text-error mt-0.5 size-4 shrink-0" />
          <div className="space-y-0.5">
            <p className="text-text-primary font-semibold">Action Needed — Update Rejected</p>
            <p className="text-text-secondary text-xs leading-relaxed">
              {activeState.latestRejectedRequest.adminNotes ??
                "Please review your uploaded documents and resubmit clear files."}
            </p>
          </div>
        </div>
      ) : null}

      {activeState.privateProfile === null ? (
        <div className="border-border-subtle bg-surface-muted flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3.5 text-xs">
          <ShieldAlert aria-hidden="true" className="text-primary mt-0.5 size-4 shrink-0" />
          <p className="text-text-primary leading-relaxed">
            Your private verification profile isn&apos;t set up yet. Add your Legal Name, Gender,
            DOB, Private Mobile, and Govt ID below to qualify for verification.
          </p>
        </div>
      ) : null}

      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-6">
        <PartnerPersonalFields
          values={personal}
          fieldErrors={fieldErrors}
          onChange={handlePersonalChange}
        />

        <ChefDocUploadPanel
          state={activeState}
          uploadedKeys={uploadedKeys}
          publishKitchenPhoto={publishPhoto}
          storageAvailable={storageAvailable}
          onDocUploaded={(field, key) => {
            setFormError(null);
            setUploadedKeys((prev) => ({ ...prev, [field]: key }));
          }}
          onTogglePublishPhoto={setPublishPhoto}
        />

        {formError ? (
          <p role="alert" className="text-error text-sm font-medium">
            {formError}
          </p>
        ) : null}

        <div className="border-border-subtle flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-text-secondary text-xs leading-relaxed">
            Your live kitchen stays open while our team reviews your updates.
          </p>
          <SubmitButton
            size="lg"
            isLoading={isSubmitting}
            loadingText="Submitting…"
            className="min-h-[48px] w-full shrink-0 sm:w-auto"
          >
            {pendingRequest ? "Update Pending Request" : "Submit for Admin Approval"}
          </SubmitButton>
        </div>
      </form>
    </div>
  );
}
