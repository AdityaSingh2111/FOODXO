// src/features/chef/chef-kyc-uploader.tsx
// Chef compliance document uploader routing through /api/partner/kyc-upload and persisting KYC keys.
"use client";

import { CheckCircle2, FileUp } from "lucide-react";
import { useId, useRef, useState } from "react";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@/components/ui";
import { uploadKycDocumentFile } from "@/features/partner/kyc-file-upload-client";
import { normalizeKycContentType } from "@/lib/validation";
import { submitChefVerificationUpdateAction } from "@/server/actions/chef-profile.actions";

export interface ChefKycUploaderProps {
  /** Chef kitchen display name surfaced in context copy. */
  readonly kitchenName: string;
}

type ChefKycDocOption = "fssai_certificate" | "identity_proof" | "kitchen_photo";

interface UploadedKycRecord {
  readonly documentType: ChefKycDocOption;
  readonly fileName: string;
  readonly objectKey: string;
}

const KYC_DOC_OPTIONS: ReadonlyArray<{ readonly value: ChefKycDocOption; readonly label: string }> =
  [
    { value: "fssai_certificate", label: "FSSAI Certificate" },
    { value: "identity_proof", label: "Identity Proof (Aadhaar / PAN)" },
    { value: "kitchen_photo", label: "Kitchen Hygiene Photo" },
  ];

const MAX_KYC_BYTES = 10 * 1024 * 1024;

function toVerificationPatch(documentType: ChefKycDocOption, objectKey: string) {
  if (documentType === "fssai_certificate") return { fssaiDocKey: objectKey };
  if (documentType === "identity_proof") return { kycDocKey: objectKey };
  return { kitchenPhotoKey: objectKey };
}

/**
 * Allows chefs to upload FSSAI, identity proof, or kitchen hygiene documents through the server
 * relay (`kyc/<userId>/<slot>/...`) and persists keys into `chef_verification_requests`.
 */
export function ChefKycUploader({ kitchenName }: ChefKycUploaderProps) {
  const inputId = useId();
  const labelId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [documentType, setDocumentType] = useState<ChefKycDocOption>("fssai_certificate");
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<readonly UploadedKycRecord[]>([]);

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    setErrorMessage(null);

    const contentType = normalizeKycContentType(file.type, file.name);
    if (!contentType) {
      const msg = "Unsupported format. Upload JPEG, PNG, WebP, or PDF documents only.";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    if (file.size <= 0 || file.size > MAX_KYC_BYTES) {
      const msg = "Compliance document must be 10 MB or smaller.";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    setIsUploading(true);
    try {
      const outcome = await uploadKycDocumentFile(documentType, file, contentType);
      if (outcome.kind === "unavailable") {
        const msg = "Online document upload is temporarily unavailable. Please try again shortly.";
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }
      if (outcome.kind !== "ok") {
        setErrorMessage(outcome.message);
        toast.error(outcome.message);
        return;
      }

      const saved = await submitChefVerificationUpdateAction(
        toVerificationPatch(documentType, outcome.objectKey)
      );
      if (!saved.ok) {
        setErrorMessage(saved.error.message);
        toast.error(saved.error.message);
        return;
      }

      setUploadedDocs((prev) => [
        {
          documentType,
          fileName: file.name,
          objectKey: outcome.objectKey,
        },
        ...prev,
      ]);
      toast.success("KYC compliance document uploaded securely.");
    } catch {
      const fallback = "Unable to upload compliance document right now.";
      setErrorMessage(fallback);
      toast.error(fallback);
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="text-lg">Compliance &amp; KYC Documents</CardTitle>
        <CardDescription>
          Upload private FSSAI registration, identity proof, or kitchen hygiene photographs for{" "}
          {kitchenName}. Files stay in private storage and are never published publicly.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1">
            <label id={labelId} className="text-text-primary block text-sm font-medium">
              Document category
            </label>
            <Select
              value={documentType}
              onValueChange={(val) => {
                const matched = KYC_DOC_OPTIONS.find((opt) => opt.value === val);
                if (matched) setDocumentType(matched.value);
              }}
            >
              <SelectTrigger aria-labelledby={labelId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KYC_DOC_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label htmlFor={inputId} className="sr-only">
              Select compliance document file
            </label>
            <input
              ref={fileInputRef}
              id={inputId}
              type="file"
              aria-label="Select compliance document file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              disabled={isUploading}
              onChange={handleFileChange}
              className="hidden"
            />
            <Button
              type="button"
              size="md"
              isLoading={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="w-full sm:w-auto"
            >
              <FileUp aria-hidden="true" className="size-4" />
              <span>{isUploading ? "Uploading..." : "Upload document"}</span>
            </Button>
          </div>
        </div>

        <p className="text-text-secondary text-xs">
          Accepted: PDF, JPEG, PNG, or WebP up to 10 MB.
        </p>

        {errorMessage ? (
          <div
            role="alert"
            className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2 text-sm font-medium"
          >
            {errorMessage}
          </div>
        ) : null}

        {uploadedDocs.length > 0 ? (
          <ul className="space-y-2" aria-label="Uploaded KYC documents">
            {uploadedDocs.map((doc) => (
              <li
                key={doc.objectKey}
                className="border-border-subtle bg-surface flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="text-text-primary truncate font-medium">{doc.fileName}</p>
                  <p className="text-text-tertiary truncate text-xs">{doc.objectKey}</p>
                </div>
                <Badge variant="success" className="gap-1">
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                  <span>Uploaded</span>
                </Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
