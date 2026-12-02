// src/app/api/chef/cover-upload/route.ts
// Authenticated chef endpoint staging sanitized kitchen photos in private R2 storage for Admin approval.
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { uploadChefKitchenCoverBytes } from "@/server/domains/kitchens/kitchens.service";

/** Validates, sanitizes, and stages a kitchen workspace photo for mandatory Admin verification. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const formData = await request.formData();
    const fileEntry = formData.get("file");

    if (!(fileEntry instanceof Blob)) {
      return NextResponse.json(
        { ok: false, error: "Select a valid image file to upload." },
        { status: 400 }
      );
    }

    const bytes = new Uint8Array(await fileEntry.arrayBuffer());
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
    if (err instanceof AppError) {
      const status =
        err.code === "UNAUTHORIZED"
          ? 401
          : err.code === "FORBIDDEN"
            ? 403
            : err.code === "NOT_FOUND"
              ? 404
              : err.code === "VALIDATION_ERROR"
                ? 400
                : 500;
      return NextResponse.json({ ok: false, error: err.message }, { status });
    }
    return NextResponse.json(
      { ok: false, error: "Unable to submit kitchen workspace photo right now." },
      { status: 400 }
    );
  }
}
