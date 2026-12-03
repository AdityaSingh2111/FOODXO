// src/app/api/chef/cover-upload/route.ts
// Authenticated Node.js chef endpoint enforcing origin, rate limit, 413 guard, and sharp WebP KYC staging.
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { routes } from "@/config/routes";
import { MAX_SERVER_KYC_PDF_BYTES } from "@/server/adapters/storage/image-sanitizer";
import {
  guardUploadRelayRequest,
  readMultipartUploadBytes,
  uploadRouteErrorResponse,
} from "@/server/adapters/storage/upload-route-helpers";
import { uploadChefKitchenCoverBytes } from "@/server/domains/kitchens/kitchens.service";

export const runtime = "nodejs";

/** Validates, sanitizes via sharp, and stages a kitchen workspace photo for mandatory Admin verification. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const rateHeaders = await guardUploadRelayRequest(request, "upload:cover");
    const { bytes } = await readMultipartUploadBytes(request, "file", MAX_SERVER_KYC_PDF_BYTES);
    const outcome = await uploadChefKitchenCoverBytes(bytes);

    if (!outcome.ok) {
      return NextResponse.json(
        { ok: false, reasonCode: outcome.reasonCode, error: outcome.error },
        { status: 503, headers: rateHeaders }
      );
    }

    revalidatePath(routes.chef.dashboard);
    revalidatePath(routes.admin.partners);

    return NextResponse.json(
      { ok: true, pendingApproval: true, objectKey: outcome.objectKey },
      { status: 200, headers: rateHeaders }
    );
  } catch (err: unknown) {
    return uploadRouteErrorResponse(err, "Unable to submit kitchen workspace photo right now.");
  }
}
