// src/app/api/account/export/route.ts
// Authenticated, rate-limited DPDP Act 2023 personal-data JSON download endpoint (`no-store`).
import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors/app-error";
import { exportCallerPersonalData } from "@/server/domains/identity/dpdp.service";

export const dynamic = "force-dynamic";

/** Returns a downloadable JSON export of the signed-in caller's personal data (`DPDP Act 2023`). */
export async function GET() {
  try {
    const payload = await exportCallerPersonalData();
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="account-data-export.json"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: unknown) {
    if (error instanceof AppError) {
      const status =
        error.code === "UNAUTHORIZED"
          ? 401
          : error.code === "FORBIDDEN"
            ? 403
            : error.code === "RATE_LIMITED"
              ? 429
              : 400;
      const retryAfter =
        error.code === "RATE_LIMITED" && typeof error.details?.retryAfterSeconds === "number"
          ? { "Retry-After": String(error.details.retryAfterSeconds) }
          : {};
      return NextResponse.json(
        { error: error.message },
        { status, headers: { "Cache-Control": "no-store", ...retryAfter } }
      );
    }

    return NextResponse.json(
      { error: "Unable to generate personal data export." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
