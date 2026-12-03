// src/app/api/chef/dish-photo-upload/route.ts
// Authenticated Node.js relay enforcing origin, rate limit, 413 guard, and sharp WebP (<=800px) -> R2.
import { NextResponse } from "next/server";

import { MAX_SERVER_KYC_PDF_BYTES } from "@/server/adapters/storage/image-sanitizer";
import {
  guardUploadRelayRequest,
  readMultipartUploadBytes,
  uploadRouteErrorResponse,
} from "@/server/adapters/storage/upload-route-helpers";
import { uploadChefDishPhotoBytes } from "@/server/domains/kitchens/kitchens.service";

export const runtime = "nodejs";

/** Validates, sanitizes, and uploads a chef's dish photo through the server relay to public R2. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const rateHeaders = await guardUploadRelayRequest(request, "upload:dish");
    const { bytes } = await readMultipartUploadBytes(request, "file", MAX_SERVER_KYC_PDF_BYTES);
    const outcome = await uploadChefDishPhotoBytes(bytes);

    if (!outcome.ok) {
      return NextResponse.json(
        { ok: false, reasonCode: outcome.reasonCode, error: outcome.error },
        { status: 503, headers: rateHeaders }
      );
    }

    return NextResponse.json(
      { ok: true, objectKey: outcome.objectKey, publicUrl: outcome.publicUrl },
      { status: 200, headers: rateHeaders }
    );
  } catch (err: unknown) {
    return uploadRouteErrorResponse(err, "Unable to process uploaded dish photograph.");
  }
}
