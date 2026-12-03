// src/app/api/chef/cover-upload/route.ts
// Authenticated Node.js chef endpoint staging sharp-sanitized WebP kitchen photos in private R2 storage.
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { routes } from "@/config/routes";
import { MAX_SERVER_KYC_PDF_BYTES } from "@/server/adapters/storage/image-sanitizer";
import {
  readMultipartUploadBytes,
  uploadRouteErrorResponse,
} from "@/server/adapters/storage/upload-route-helpers";
import { uploadChefKitchenCoverBytes } from "@/server/domains/kitchens/kitchens.service";

export const runtime = "nodejs";

/** Validates, sanitizes via sharp, and stages a kitchen workspace photo for mandatory Admin verification. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const { bytes } = await readMultipartUploadBytes(request, "file", MAX_SERVER_KYC_PDF_BYTES);
    const outcome = await uploadChefKitchenCoverBytes(bytes);

    if (!outcome.ok) {
      return NextResponse.json(
        { ok: false, reasonCode: outcome.reasonCode, error: outcome.error },
        { status: 503 }
      );
    }

    revalidatePath(routes.chef.dashboard);
    revalidatePath(routes.admin.partners);

    return NextResponse.json(
      { ok: true, pendingApproval: true, objectKey: outcome.objectKey },
      { status: 200 }
    );
  } catch (err: unknown) {
    return uploadRouteErrorResponse(err, "Unable to submit kitchen workspace photo right now.");
  }
}
