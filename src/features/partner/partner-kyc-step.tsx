// src/features/partner/partner-kyc-step.tsx
// Step 3 KYC document uploader slots using presigned upload URLs with resilient verification fallback.
"use client";

import { Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { toast } from "@/components/ui";
import { PARTNER_KYC_SLOTS, normalizeKycContentType } from "@/lib/validation";

import { PartnerKycPublishConsent } from "./partner-kyc-consent";
import {
  PartnerKycSlotCard,
  requestPresignedSlotUpload,
  uploadViaServerRelay,
} from "./partner-kyc-slot-card";
import { PARTNER_KYC_LABELS } from "./types";

import type { KycSlotPreview } from "./partner-kyc-slot-card";
import type { PartnerKycDocKeyField } from "./types";
import type { KycDocKeys, KycUploadMimeType, PartnerKycSlot } from "@/lib/validation";

export interface PartnerKycStepProps {
  readonly kycDocKeys: KycDocKeys;
  readonly storageAvailable?: boolean | undefined;
  readonly onUpdateKey: (field: PartnerKycDocKeyField, key: string) => void;
  readonly onTogglePublishPhoto?: ((publish: boolean) => void) | undefined;
}

interface FailedUploadAttempt {
  readonly file: File;
  readonly contentType: KycUploadMimeType;
  readonly message: string;
}

const MAX_BYTES = 10 * 1024 * 1024;

/** Renders FSSAI Certificate, Government ID, and Kitchen Photo upload cards with graceful fallback. */
export function PartnerKycStep({
  kycDocKeys,
  storageAvailable = true,
  onUpdateKey,
  onTogglePublishPhoto,
}: PartnerKycStepProps) {
  const [uploadingSlot, setUploadingSlot] = useState<PartnerKycSlot | null>(null);
  const [storageUnavailable, setStorageUnavailable] = useState(!storageAvailable);
  const [attachedSlots, setAttachedSlots] = useState<Readonly<Record<string, string>>>({});
  const [failedSlots, setFailedSlots] = useState<
    Partial<Record<PartnerKycSlot, FailedUploadAttempt>>
  >({});
  const [previews, setPreviews] = useState<Partial<Record<PartnerKycSlot, KycSlotPreview>>>({});
  const previewUrlsRef = useRef<Partial<Record<PartnerKycSlot, string>>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const urlsRef = previewUrlsRef;
    return () => {
      Object.values(urlsRef.current).forEach((url) => {
        if (url && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(url);
      });
    };
  }, []);

  function attachLocalPreview(slot: PartnerKycSlot, file: File, contentType: string) {
    if (typeof URL.createObjectURL !== "function") return;
    const prevUrl = previewUrlsRef.current[slot];
    if (prevUrl && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(prevUrl);
    const nextUrl = URL.createObjectURL(file);
    previewUrlsRef.current[slot] = nextUrl;
    setPreviews((prev) => ({
      ...prev,
      [slot]: { url: nextUrl, fileName: file.name, isImage: contentType.startsWith("image/") },
    }));
  }

  function markAttachedWithoutStorage(
    slot: PartnerKycSlot,
    file: File,
    contentType: KycUploadMimeType
  ) {
    setStorageUnavailable(true);
    attachLocalPreview(slot, file, contentType);
    setAttachedSlots((prev) => ({ ...prev, [slot]: file.name }));
    toast.success(`${file.name} attached.`);
  }

  async function uploadKycFile(slot: PartnerKycSlot, file: File, contentType: KycUploadMimeType) {
    const meta = PARTNER_KYC_LABELS[slot];
    setErrorMsg(null);
    setFailedSlots((prev) => {
      if (!prev[slot]) return prev;
      const next = { ...prev };
      delete next[slot];
      return next;
    });

    if (!storageAvailable) {
      markAttachedWithoutStorage(slot, file, contentType);
      return;
    }

    setUploadingSlot(slot);
    try {
      const prep = await requestPresignedSlotUpload(slot, contentType, file.size);
      if (prep.kind === "auth_error") {
        setErrorMsg(prep.message);
        toast.error(prep.message);
        return;
      }
      if (prep.kind === "unavailable") {
        markAttachedWithoutStorage(slot, file, contentType);
        return;
      }

      let directPutOk = false;
      try {
        const putRes = await fetch(prep.data.uploadUrl ?? "", {
          method: "PUT",
          headers: { "Content-Type": contentType },
          body: file,
        });
        directPutOk = putRes.ok;
      } catch {
        directPutOk = false;
      }

      if (directPutOk && prep.data.objectKey) {
        attachLocalPreview(slot, file, contentType);
        onUpdateKey(meta.fieldKey, prep.data.objectKey);
        toast.success(`${meta.title} uploaded securely.`);
        return;
      }

      const relay = await uploadViaServerRelay(slot, file);
      if (relay.kind === "ok") {
        attachLocalPreview(slot, file, contentType);
        onUpdateKey(meta.fieldKey, relay.objectKey);
        toast.success(`${meta.title} uploaded securely.`);
        return;
      }
      if (relay.kind === "unavailable") {
        markAttachedWithoutStorage(slot, file, contentType);
        return;
      }
      if (relay.kind === "client_error") {
        setErrorMsg(relay.message);
        toast.error(relay.message);
        return;
      }
      const msg = "Upload interrupted. Please retry or continue without uploading.";
      setFailedSlots((prev) => ({ ...prev, [slot]: { file, contentType, message: msg } }));
      toast.error(msg);
    } finally {
      setUploadingSlot(null);
    }
  }

  async function handleFileSelect(
    slot: PartnerKycSlot,
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    const contentType = normalizeKycContentType(file.type, file.name);
    if (!contentType) {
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
    await uploadKycFile(slot, file, contentType);
  }

  const showUnavailableNotice = !storageAvailable || storageUnavailable;

  return (
    <div className="space-y-4">
      <p className="text-text-secondary text-sm">
        Clear photo or PDF · Max 10 MB per document. Files are kept strictly private for
        verification.
      </p>

      {showUnavailableNotice ? (
        <div
          role="status"
          className="border-border-subtle bg-surface-muted flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3.5 text-sm"
        >
          <Info aria-hidden="true" className="text-text-secondary mt-0.5 size-4 shrink-0" />
          <p className="text-text-primary leading-relaxed">
            Online document upload is temporarily unavailable. You can submit your application now,
            and our onboarding team will collect your FSSAI &amp; ID documents via WhatsApp/email
            during verification.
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
          const failed = failedSlots[slot];
          return (
            <PartnerKycSlotCard
              key={slot}
              slot={slot}
              title={meta.title}
              helper={meta.helper}
              uploadedKey={kycDocKeys[meta.fieldKey]}
              attachedFileName={attachedSlots[slot]}
              preview={previews[slot]}
              isBusy={uploadingSlot === slot}
              retryMessage={failed?.message}
              onFileChange={(e) => void handleFileSelect(slot, e)}
              onRetry={
                failed ? () => void uploadKycFile(slot, failed.file, failed.contentType) : undefined
              }
            />
          );
        })}
      </div>

      <PartnerKycPublishConsent
        checked={kycDocKeys.publishKitchenPhoto ?? true}
        onChange={(publish) => onTogglePublishPhoto?.(publish)}
      />
    </div>
  );
}
