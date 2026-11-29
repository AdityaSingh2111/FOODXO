// src/features/partner/partner-kyc-step.tsx
// Step 3 KYC document uploader slots using presigned R2 URLs with clean local-dev fallback.
"use client";

import { CheckCircle2, FileUp, Info } from "lucide-react";
import { useState } from "react";

import { Badge, Button, Card, CardContent, toast } from "@/components/ui";
import { PARTNER_KYC_SLOTS } from "@/lib/validation";
import { requestPartnerKycUploadUrlAction } from "@/server/actions/partner.actions";

import { PARTNER_KYC_LABELS } from "./types";

import type { KycDocKeys, PartnerKycSlot } from "@/lib/validation";

export interface PartnerKycStepProps {
  readonly kycDocKeys: KycDocKeys;
  readonly onUpdateKey: (field: keyof KycDocKeys, key: string) => void;
}

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const MAX_BYTES = 10 * 1024 * 1024;

/** Renders FSSAI Certificate, Government ID, and Kitchen Photo R2 upload cards with local-dev fallback. */
export function PartnerKycStep({ kycDocKeys, onUpdateKey }: PartnerKycStepProps) {
  const [uploadingSlot, setUploadingSlot] = useState<PartnerKycSlot | null>(null);
  const [localFallbackSlots, setLocalFallbackSlots] = useState<Readonly<Record<string, string>>>(
    {}
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleFileSelect(
    slot: PartnerKycSlot,
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    const contentType = file.type.trim().toLowerCase();
    if (!ALLOWED_TYPES.has(contentType)) {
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

    const meta = PARTNER_KYC_LABELS[slot];
    setUploadingSlot(slot);
    try {
      const res = await requestPartnerKycUploadUrlAction({
        documentType: slot,
        contentType,
        fileSizeBytes: file.size,
      });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        toast.error(res.error.message);
        return;
      }

      if (!res.data.configured || !res.data.uploadUrl || !res.data.objectKey) {
        setLocalFallbackSlots((prev) => ({ ...prev, [slot]: file.name }));
        toast.success(`${file.name} noted (local preview mode without R2 credentials).`);
        return;
      }

      const putRes = await fetch(res.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: file,
      });
      if (!putRes.ok) {
        const msg = "Object storage upload failed. Please try again.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      onUpdateKey(meta.fieldKey, res.data.objectKey);
      toast.success(`${meta.title} uploaded securely.`);
    } catch {
      const msg = "Unable to prepare document upload right now.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setUploadingSlot(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="border-border-subtle bg-surface-muted flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3 text-xs">
        <Info aria-hidden="true" className="text-info mt-0.5 size-4 shrink-0" />
        <p className="text-text-secondary leading-relaxed">
          Documents upload directly into private storage. If local object storage (`R2_*`) is not
          configured in this environment, you can still submit your application with your 14-digit
          FSSAI number.
        </p>
      </div>

      {errorMsg ? (
        <p role="alert" className="text-error text-xs font-medium">
          {errorMsg}
        </p>
      ) : null}

      <div className="space-y-3">
        {PARTNER_KYC_SLOTS.map((slot) => {
          const meta = PARTNER_KYC_LABELS[slot];
          const uploadedKey = kycDocKeys[meta.fieldKey];
          const localFileName = localFallbackSlots[slot];
          const inputId = `kyc-upload-${slot}`;
          const isBusy = uploadingSlot === slot;

          return (
            <Card key={slot}>
              <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor={inputId} className="text-text-primary text-sm font-semibold">
                      {meta.title}
                    </label>
                    {uploadedKey ? (
                      <Badge variant="success" className="gap-1">
                        <CheckCircle2 aria-hidden="true" className="size-3" />
                        <span>Uploaded</span>
                      </Badge>
                    ) : localFileName ? (
                      <Badge variant="info">Local preview: {localFileName}</Badge>
                    ) : (
                      <Badge variant="neutral">Optional in local dev</Badge>
                    )}
                  </div>
                  <p className="text-text-secondary text-xs">{meta.helper}</p>
                </div>

                <div className="shrink-0">
                  <input
                    id={inputId}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf"
                    className="sr-only"
                    onChange={(e) => void handleFileSelect(slot, e)}
                    disabled={isBusy}
                  />
                  <Button asChild variant="outline" size="md" disabled={isBusy}>
                    <label htmlFor={inputId} className="cursor-pointer">
                      <FileUp aria-hidden="true" className="size-4" />
                      <span>
                        {isBusy ? "Uploading…" : uploadedKey ? "Replace file" : "Choose file"}
                      </span>
                    </label>
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
