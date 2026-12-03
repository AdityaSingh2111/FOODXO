// src/server/security/origin-guard.ts
// Same-origin CSRF/Origin header validator for browser-facing mutating API Route Handlers.
import "server-only";

import { getCanonicalSiteUrl } from "@/config/brand";
import { AppError } from "@/lib/errors/app-error";

function normalizeOrigin(rawUrl: string | null): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    return new URL(rawUrl.trim()).origin.toLowerCase();
  } catch {
    return null;
  }
}

function buildAllowedOriginSet(request: Request): Set<string> {
  const allowed = new Set<string>();
  const requestOrigin = normalizeOrigin(request.url);
  if (requestOrigin) allowed.add(requestOrigin);

  const canonicalOrigin = normalizeOrigin(getCanonicalSiteUrl());
  if (canonicalOrigin) allowed.add(canonicalOrigin);

  const nextUrl = (request as { readonly nextUrl?: URL }).nextUrl;
  if (nextUrl?.origin) {
    allowed.add(nextUrl.origin.toLowerCase());
  }

  return allowed;
}

/**
 * Verifies that a browser-facing mutating API request originates from a trusted first-party
 * origin via `Sec-Fetch-Site`, `Origin`, or `Referer` fallback, throwing `AppError("FORBIDDEN")` (403).
 */
export function assertSameOriginRequest(request: Request): void {
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    throw new AppError("FORBIDDEN", "Cross-site requests are not permitted.");
  }

  const allowedOrigins = buildAllowedOriginSet(request);
  const rawOrigin = request.headers.get("origin");
  if (rawOrigin !== null) {
    const normalized = normalizeOrigin(rawOrigin);
    if (!normalized || !allowedOrigins.has(normalized)) {
      throw new AppError("FORBIDDEN", "Untrusted request origin.");
    }
    return;
  }

  const rawReferer = request.headers.get("referer");
  if (rawReferer !== null) {
    const normalizedRef = normalizeOrigin(rawReferer);
    if (!normalizedRef || !allowedOrigins.has(normalizedRef)) {
      throw new AppError("FORBIDDEN", "Untrusted request referer.");
    }
    return;
  }

  if (process.env.NODE_ENV === "production") {
    throw new AppError("FORBIDDEN", "Origin verification header required.");
  }
}
