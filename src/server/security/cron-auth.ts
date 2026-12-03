// src/server/security/cron-auth.ts
// Constant-time CRON_SECRET Bearer token verification for scheduled Vercel & Cloudflare Worker crons.
import "server-only";

import { timingSafeEqual } from "node:crypto";

import { getServerEnv } from "@/config/env.server";
import { AppError } from "@/lib/errors/app-error";

function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) return null;

  const trimmed = authorizationHeader.trim();
  const spaceIndex = trimmed.indexOf(" ");
  if (spaceIndex <= 0) return null;

  const scheme = trimmed.slice(0, spaceIndex).toLowerCase();
  const token = trimmed.slice(spaceIndex + 1).trim();
  if (scheme !== "bearer" || token.length === 0) return null;

  return token;
}

/**
 * Validates `Authorization: Bearer <CRON_SECRET>` using `node:crypto` `timingSafeEqual`.
 * Fails closed whenever `CRON_SECRET` is unset, missing, malformed, or mismatched.
 */
export function assertCronAuthorized(request: Request): void {
  const secret = getServerEnv().CRON_SECRET?.trim();
  if (!secret) {
    throw new AppError("UNAUTHORIZED", "Cron authorization is not configured.", {
      unconfigured: true,
    });
  }

  const providedToken = extractBearerToken(request.headers.get("authorization"));
  if (!providedToken) {
    throw new AppError("UNAUTHORIZED", "Missing or malformed cron authorization header.");
  }

  const expectedBuffer = Buffer.from(secret, "utf8");
  const providedBuffer = Buffer.from(providedToken, "utf8");

  if (expectedBuffer.length !== providedBuffer.length) {
    timingSafeEqual(expectedBuffer, expectedBuffer);
    throw new AppError("UNAUTHORIZED", "Invalid cron authorization token.");
  }

  if (!timingSafeEqual(expectedBuffer, providedBuffer)) {
    throw new AppError("UNAUTHORIZED", "Invalid cron authorization token.");
  }
}
