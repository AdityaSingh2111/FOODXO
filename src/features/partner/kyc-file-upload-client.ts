// src/features/partner/kyc-file-upload-client.ts
// Shared presigned-PUT -> /api/partner/kyc-upload server-relay client helper for KYC and kitchen docs.
"use client";

import { requestPartnerKycUploadUrlAction } from "@/server/actions/partner.actions";

import type { KycUploadMimeType, PartnerKycSlot } from "@/lib/validation";

const AUTH_OR_INPUT_ERROR_CODES = new Set(["UNAUTHORIZED", "FORBIDDEN", "VALIDATION_ERROR"]);

export type KycFileUploadOutcome =
  | { readonly kind: "ok"; readonly objectKey: string }
  | { readonly kind: "unavailable" }
  | { readonly kind: "auth_error"; readonly message: string }
  | { readonly kind: "client_error"; readonly message: string }
  | { readonly kind: "network_error"; readonly message: string };

async function uploadViaServerRelay(
  slot: PartnerKycSlot,
  file: File
): Promise<KycFileUploadOutcome> {
  try {
    const formData = new FormData();
    formData.set("documentType", slot);
    formData.set("file", file);

    const res = await fetch("/api/partner/kyc-upload", { method: "POST", body: formData });
    if (res.status === 413) {
      return {
        kind: "client_error",
        message: "Photo exceeds fallback upload limit (4 MB). Use a smaller image or continue.",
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
    if (res.status >= 400 && res.status < 500 && typeof body?.error === "string") {
      return { kind: "client_error", message: body.error };
    }
    return { kind: "network_error", message: "Upload interrupted. Please retry or continue." };
  } catch {
    return { kind: "network_error", message: "Upload interrupted. Please retry or continue." };
  }
}

/** Uploads a KYC or kitchen workspace file via short-lived presigned PUT with server-relay fallback. */
export async function uploadKycDocumentFile(
  slot: PartnerKycSlot,
  file: File,
  contentType: KycUploadMimeType
): Promise<KycFileUploadOutcome> {
  try {
    const prep = await requestPartnerKycUploadUrlAction({
      documentType: slot,
      contentType,
      fileSizeBytes: file.size,
    });
    if (!prep.ok) {
      return AUTH_OR_INPUT_ERROR_CODES.has(prep.error.code)
        ? { kind: "auth_error", message: prep.error.message }
        : { kind: "unavailable" };
    }
    if (
      !prep.data.configured ||
      prep.data.storageUnavailable ||
      !prep.data.uploadUrl ||
      !prep.data.objectKey
    ) {
      return { kind: "unavailable" };
    }

    try {
      const putRes = await fetch(prep.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: file,
      });
      if (putRes.ok) return { kind: "ok", objectKey: prep.data.objectKey };
    } catch {
      // Browser CORS/network failure cleanly falls back to same-origin server relay.
    }

    return uploadViaServerRelay(slot, file);
  } catch {
    return { kind: "unavailable" };
  }
}
