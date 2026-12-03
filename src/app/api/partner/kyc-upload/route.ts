// src/app/api/partner/kyc-upload/route.ts
// Authenticated Node.js KYC upload relay enforcing origin, rate limit, Content-Length 413, sharp/PDF, and R2.
import { NextResponse } from "next/server";

import { MAX_SERVER_KYC_PDF_BYTES } from "@/server/adapters/storage/image-sanitizer";
import {
  guardUploadRelayRequest,
  readMultipartUploadBytes,
  uploadRouteErrorResponse,
} from "@/server/adapters/storage/upload-route-helpers";
import { uploadPartnerKycDocumentViaServer } from "@/server/domains/kitchens/partner-kyc-upload.service";

export const runtime = "nodejs";

/** Uploads a chef onboarding or verification KYC document via server-side sanitization and R2 PUT. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const rateHeaders = await guardUploadRelayRequest(request, "upload:kyc");
    const { bytes, formData } = await readMultipartUploadBytes(
      request,
      "file",
      MAX_SERVER_KYC_PDF_BYTES
    );
    const documentType = formData.get("documentType");
    const result = await uploadPartnerKycDocumentViaServer({ documentType, bytes });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, storageUnavailable: true, reasonCode: result.reasonCode },
        { status: 503, headers: rateHeaders }
      );
    }

    return NextResponse.json(
      { ok: true, objectKey: result.objectKey },
      { status: 200, headers: rateHeaders }
    );
  } catch (err: unknown) {
    return uploadRouteErrorResponse(err, "Unable to process uploaded document.");
  }
}
