// src/features/partner/kyc-file-upload-client.ts
// Client helper resizing images on canvas and uploading KYC/kitchen docs strictly via server relay.
"use client";

import { routes } from "@/config/routes";
import { downscaleImageFileForUpload } from "@/lib/media/client-image-resize";

import type { KycUploadMimeType, PartnerKycSlot } from "@/lib/validation";

export const MAX_CLIENT_KYC_PDF_BYTES = 4 * 1024 * 1024;

export type KycFileUploadOutcome =
  | { readonly kind: "ok"; readonly objectKey: string }
  | { readonly kind: "unavailable" }
  | { readonly kind: "auth_error"; readonly message: string }
  | { readonly kind: "client_error"; readonly message: string }
  | { readonly kind: "network_error"; readonly message: string };

/**
 * Resizes images to <= 1600px / < 1.5 MB on canvas (and bounds PDFs <= 4 MB), then uploads
 * exclusively through `/api/partner/kyc-upload` so the server strips EXIF/GPS and validates bytes.
 */
export async function uploadKycDocumentFile(
  slot: PartnerKycSlot,
  file: File,
  contentType: KycUploadMimeType
): Promise<KycFileUploadOutcome> {
  if (contentType === "application/pdf" && file.size > MAX_CLIENT_KYC_PDF_BYTES) {
    return {
      kind: "client_error",
      message: "PDF documents must be 4 MB or smaller. Upload a smaller PDF or image.",
    };
  }

  try {
    const preparedFile =
      contentType === "application/pdf"
        ? file
        : await downscaleImageFileForUpload(file, {
            maxEdge: 1600,
            maxTargetBytes: 1_500_000,
          });

    const formData = new FormData();
    formData.set("documentType", slot);
    formData.set("file", preparedFile);

    const res = await fetch(routes.api.partnerKycUpload, { method: "POST", body: formData });
    if (res.status === 413) {
      return {
        kind: "client_error",
        message: "Document exceeds the server upload limit (4 MB). Use a smaller image or PDF.",
      };
    }

    const body = (await res.json().catch(() => null)) as {
      readonly ok?: boolean;
      readonly objectKey?: string;
      readonly storageUnavailable?: boolean;
      readonly error?: string;
    } | null;

    if (res.ok && body?.ok && typeof body.objectKey === "string") {
      return { kind: "ok", objectKey: body.objectKey };
    }
    if (body?.storageUnavailable) return { kind: "unavailable" };
    if (res.status === 401 || res.status === 403) {
      return {
        kind: "auth_error",
        message: body?.error ?? "Please sign in to upload verification documents.",
      };
    }
    if (res.status >= 400 && res.status < 500 && typeof body?.error === "string") {
      return { kind: "client_error", message: body.error };
    }
    return { kind: "network_error", message: "Upload interrupted. Please retry or continue." };
  } catch {
    return { kind: "network_error", message: "Upload interrupted. Please retry or continue." };
  }
}
