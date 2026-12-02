// src/features/chef/chef-doc-upload-panel.tsx
// Document upload slots for /chef/profile reusing shared KYC presign + server relay and status badges.
"use client";

import { Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { toast } from "@/components/ui";
import { uploadKycDocumentFile } from "@/features/partner/kyc-file-upload-client";
import { PartnerKycPublishConsent } from "@/features/partner/partner-kyc-consent";
import { PartnerKycSlotCard } from "@/features/partner/partner-kyc-slot-card";
import { PARTNER_KYC_LABELS } from "@/features/partner/types";
import { PARTNER_KYC_SLOTS, normalizeKycContentType } from "@/lib/validation";

import type { KycSlotPreview, KycSlotStatusBadge } from "@/features/partner/partner-kyc-slot-card";
import type { ChefVerificationStateResponse } from "@/lib/domain/chef-verification.types";
import type { PartnerKycSlot } from "@/lib/validation";

export interface ChefDocKeysPatch {
  readonly kycDocKey?: string | undefined;
  readonly fssaiDocKey?: string | undefined;
  readonly kitchenPhotoKey?: string | undefined;
}

export interface ChefDocUploadPanelProps {
  readonly state: ChefVerificationStateResponse;
  readonly uploadedKeys: ChefDocKeysPatch;
  readonly publishKitchenPhoto: boolean;
  readonly storageAvailable: boolean;
  readonly onDocUploaded: (field: keyof ChefDocKeysPatch, objectKey: string) => void;
  readonly onTogglePublishPhoto: (publish: boolean) => void;
}

interface FailedAttempt {
  readonly file: File;
  readonly contentType: NonNullable<ReturnType<typeof normalizeKycContentType>>;
  readonly message: string;
}

const MAX_BYTES = 10 * 1024 * 1024;

function resolveSlotBadge(
  slot: PartnerKycSlot,
  state: ChefVerificationStateResponse,
  uploadedKeys: ChefDocKeysPatch
): KycSlotStatusBadge {
  const { privateProfile: p, pendingRequest: r, kitchen: k } = state;
  if (slot === "fssai_certificate") {
    if (uploadedKeys.fssaiDocKey || r?.proposedFssaiDocKey) {
      return { label: "Pending approval", variant: "warning" };
    }
    if (p?.fssaiDocKey && p.fssaiVerifiedAt) return { label: "Verified", variant: "success" };
    if (p?.fssaiDocKey) return { label: "On file", variant: "info" };
    return { label: "Not uploaded", variant: "neutral" };
  }
  if (slot === "identity_proof") {
    if (uploadedKeys.kycDocKey || r?.proposedKycDocKey) {
      return { label: "Pending approval", variant: "warning" };
    }
    if (p?.kycDocKey && p.kycVerifiedAt) return { label: "Verified", variant: "success" };
    if (p?.kycDocKey) return { label: "On file", variant: "info" };
    return { label: "Not uploaded", variant: "neutral" };
  }
  if (uploadedKeys.kitchenPhotoKey || r?.proposedKitchenPhotoKey) {
    return { label: "Pending approval", variant: "warning" };
  }
  if (k.coverImageUrl) return { label: "Verified", variant: "success" };
  if (p?.kitchenPhotoKey) return { label: "On file", variant: "info" };
  return { label: "Not uploaded", variant: "neutral" };
}

function slotToPatchField(slot: PartnerKycSlot): keyof ChefDocKeysPatch {
  if (slot === "fssai_certificate") return "fssaiDocKey";
  if (slot === "identity_proof") return "kycDocKey";
  return "kitchenPhotoKey";
}

/** Upload panel for Govt ID, FSSAI Certificate, and Kitchen Workspace photo on `/chef/profile`. */
export function ChefDocUploadPanel({
  state,
  uploadedKeys,
  publishKitchenPhoto,
  storageAvailable,
  onDocUploaded,
  onTogglePublishPhoto,
}: ChefDocUploadPanelProps) {
  const [busySlot, setBusySlot] = useState<PartnerKycSlot | null>(null);
  const [storageDown, setStorageDown] = useState(!storageAvailable);
  const [attached, setAttached] = useState<Partial<Record<PartnerKycSlot, string>>>({});
  const [failed, setFailed] = useState<Partial<Record<PartnerKycSlot, FailedAttempt>>>({});
  const [previews, setPreviews] = useState<Partial<Record<PartnerKycSlot, KycSlotPreview>>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const urlsRef = useRef<Partial<Record<PartnerKycSlot, string>>>({});

  useEffect(() => {
    const active = urlsRef;
    return () => {
      Object.values(active.current).forEach((u) => {
        if (u && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(u);
      });
    };
  }, []);

  function attachPreview(slot: PartnerKycSlot, file: File, mime: string) {
    if (typeof URL.createObjectURL !== "function") return;
    const old = urlsRef.current[slot];
    if (old && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(old);
    const url = URL.createObjectURL(file);
    urlsRef.current[slot] = url;
    setPreviews((prev) => ({
      ...prev,
      [slot]: { url, fileName: file.name, isImage: mime.startsWith("image/") },
    }));
  }

  async function processUpload(
    slot: PartnerKycSlot,
    file: File,
    mime: NonNullable<ReturnType<typeof normalizeKycContentType>>
  ) {
    setErrorMsg(null);
    setFailed((prev) => ({ ...prev, [slot]: undefined }));
    if (!storageAvailable) {
      setStorageDown(true);
      attachPreview(slot, file, mime);
      setAttached((prev) => ({ ...prev, [slot]: file.name }));
      toast.success(`${file.name} selected.`);
      return;
    }

    setBusySlot(slot);
    try {
      const outcome = await uploadKycDocumentFile(slot, file, mime);
      if (outcome.kind === "ok") {
        attachPreview(slot, file, mime);
        onDocUploaded(slotToPatchField(slot), outcome.objectKey);
        toast.success(`${PARTNER_KYC_LABELS[slot].title} staged for Admin approval.`);
        return;
      }
      if (outcome.kind === "unavailable") {
        setStorageDown(true);
        attachPreview(slot, file, mime);
        setAttached((prev) => ({ ...prev, [slot]: file.name }));
        toast.error("Online document upload is temporarily unavailable.");
        return;
      }
      if (outcome.kind === "auth_error" || outcome.kind === "client_error") {
        setErrorMsg(outcome.message);
        toast.error(outcome.message);
        return;
      }
      setFailed((prev) => ({
        ...prev,
        [slot]: { file, contentType: mime, message: outcome.message },
      }));
      toast.error(outcome.message);
    } finally {
      setBusySlot(null);
    }
  }

  async function handleSelect(slot: PartnerKycSlot, event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const mime = normalizeKycContentType(file.type, file.name);
    if (!mime) {
      const msg = "Upload JPEG, PNG, WebP, or PDF documents only.";
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      const msg = "Each KYC document must be 10 MB or smaller.";
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    await processUpload(slot, file, mime);
  }

  return (
    <section aria-labelledby="chef-docs-heading" className="space-y-3">
      <div className="space-y-1">
        <h2 id="chef-docs-heading" className="text-text-primary text-base font-semibold">
          KYC Documents &amp; Workspace Photo
        </h2>
        <p className="text-text-secondary text-xs">
          Govt ID &amp; FSSAI documents remain strictly private. Workspace cover photos go live only
          after Admin approval.
        </p>
      </div>

      {!storageAvailable || storageDown ? (
        <div
          role="status"
          className="border-border-subtle bg-surface-muted flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3.5 text-xs"
        >
          <Info aria-hidden="true" className="text-text-secondary mt-0.5 size-4 shrink-0" />
          <p className="text-text-primary leading-relaxed">
            Online document upload is temporarily unavailable. You can still update your personal
            details now and attach documents later when storage is back online.
          </p>
        </div>
      ) : null}

      {errorMsg ? (
        <p role="alert" className="text-error text-xs font-medium">
          {errorMsg}
        </p>
      ) : null}

      <div className="space-y-3">
        {PARTNER_KYC_SLOTS.map((slot) => {
          const meta = PARTNER_KYC_LABELS[slot];
          const retry = failed[slot];
          return (
            <PartnerKycSlotCard
              key={slot}
              slot={slot}
              title={meta.title}
              helper={meta.helper}
              statusBadge={resolveSlotBadge(slot, state, uploadedKeys)}
              attachedFileName={attached[slot]}
              preview={previews[slot]}
              isBusy={busySlot === slot}
              retryMessage={retry?.message}
              onFileChange={(e) => void handleSelect(slot, e)}
              onRetry={
                retry ? () => void processUpload(slot, retry.file, retry.contentType) : undefined
              }
            />
          );
        })}
      </div>

      <PartnerKycPublishConsent checked={publishKitchenPhoto} onChange={onTogglePublishPhoto} />
    </section>
  );
}
