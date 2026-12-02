// src/app/api/partner/kyc-upload/route.ts
// Authenticated same-origin KYC upload relay enforcing magic bytes, EXIF stripping, and R2 fallback.
import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors/app-error";
import { uploadPartnerKycDocumentViaServer } from "@/server/domains/kitchens/partner-kyc-upload.service";

/** Uploads a chef onboarding KYC document via server-side validation and R2 PUT relay. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const formData = await request.formData();
    const documentType = formData.get("documentType");
    const fileEntry = formData.get("file");

    if (!(fileEntry instanceof Blob)) {
      return NextResponse.json(
        { ok: false, error: "Select a valid document file to upload." },
        { status: 400 }
      );
    }

    const bytes = new Uint8Array(await fileEntry.arrayBuffer());
    const result = await uploadPartnerKycDocumentViaServer({ documentType, bytes });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, storageUnavailable: true, reasonCode: result.reasonCode },
        { status: 503 }
      );
    }

    return NextResponse.json({ ok: true, objectKey: result.objectKey }, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof AppError) {
      const status =
        err.code === "UNAUTHORIZED"
          ? 401
          : err.code === "FORBIDDEN"
            ? 403
            : err.code === "VALIDATION_ERROR"
              ? 400
              : 500;
      return NextResponse.json({ ok: false, error: err.message }, { status });
    }
    return NextResponse.json(
      { ok: false, error: "Unable to process uploaded document." },
      { status: 400 }
    );
  }
}
