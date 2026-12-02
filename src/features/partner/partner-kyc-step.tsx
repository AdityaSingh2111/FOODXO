// src/features/partner/partner-kyc-step.tsx
// Step 3 KYC document uploader slots using presigned R2 URLs with clean local-dev fallback.
"use client";

import { CheckCircle2, FileText, FileUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";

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

interface LocalKycPreview {
  readonly url: string;
  readonly fileName: string;
  readonly isImage: boolean;
}

/** Renders FSSAI Certificate, Government ID, and Kitchen Photo R2 upload cards with local-dev fallback and image thumbnails. */
export function PartnerKycStep({ kycDocKeys, onUpdateKey }: PartnerKycStepProps) {
  const [uploadingSlot, setUploadingSlot] = useState<PartnerKycSlot | null>(null);
  const [localFallbackSlots, setLocalFallbackSlots] = useState<Readonly<Record<string, string>>>(
    {}
  );
  const [previews, setPreviews] = useState<Partial<Record<PartnerKycSlot, LocalKycPreview>>>({});
  const previewUrlsRef = useRef<Partial<Record<PartnerKycSlot, string>>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const urlsRef = previewUrlsRef;
    return () => {
      Object.values(urlsRef.current).forEach((url) => {
        if (url && typeof URL.revokeObjectURL === "function") {
          URL.revokeObjectURL(url);
        }
      });
    };
  }, []);

  function attachLocalPreview(slot: PartnerKycSlot, file: File, contentType: string) {
    if (typeof URL.createObjectURL !== "function") return;
    const prevUrl = previewUrlsRef.current[slot];
    if (prevUrl && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(prevUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    previewUrlsRef.current[slot] = nextUrl;
    setPreviews((prev) => ({
      ...prev,
      [slot]: {
        url: nextUrl,
        fileName: file.name,
        isImage: contentType.startsWith("image/"),
      },
    }));
  }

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
        attachLocalPreview(slot, file, contentType);
        setLocalFallbackSlots((prev) => ({ ...prev, [slot]: file.name }));
        toast.success(`${file.name} attached.`);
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

      attachLocalPreview(slot, file, contentType);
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
      <p className="text-text-secondary text-sm">
        Clear photo or PDF · Max 10 MB per document. Files are kept strictly private for
        verification.
      </p>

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
          const preview = previews[slot];
          const inputId = `kyc-upload-${slot}`;
          const isBusy = uploadingSlot === slot;

          return (
            <Card key={slot}>
              <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-start gap-3">
                  {preview ? (
                    preview.isImage ? (
                      // eslint-disable-next-line @next/next/no-img-element -- local blob preview via createObjectURL
                      <img
                        src={preview.url}
                        alt={`${meta.title} preview`}
                        className="border-border-subtle size-12 shrink-0 rounded-[var(--radius-md)] border object-cover"
                      />
                    ) : (
                      <div className="border-border-subtle bg-surface-muted text-text-secondary flex size-12 shrink-0 items-center justify-center rounded-[var(--radius-md)] border">
                        <FileText aria-hidden="true" className="size-5" />
                      </div>
                    )
                  ) : null}
                  <div className="min-w-0 space-y-1">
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
                        <Badge variant="info">Attached: {localFileName}</Badge>
                      ) : null}
                    </div>
                    <p className="text-text-secondary text-xs">{meta.helper}</p>
                  </div>
                </div>

                <div className="shrink-0">
                  <input
                    id={inputId}
                    type="file"
                    accept="image/*,application/pdf"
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
