// src/app/api/chef/cover-upload/route.ts
// Authenticated chef endpoint for uploading and publishing sanitized Home Kitchen Workspace photos.
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { uploadChefKitchenCoverBytes } from "@/server/domains/kitchens/kitchens.service";

/** Validates, sanitizes, publishes, and binds a kitchen workspace cover photo for the active chef. */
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
    revalidatePath(routes.public.home);
    revalidatePath(routes.public.kitchens);
    revalidatePath(routes.public.kitchen(outcome.kitchen.slug));

    return NextResponse.json({ ok: true, publicUrl: outcome.publicUrl }, { status: 200 });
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
      { ok: false, error: "Unable to upload kitchen workspace photo right now." },
      { status: 400 }
    );
  }
}
