// src/lib/auth/safe-redirect.ts
// Pure same-origin relative redirect sanitizer preventing open-redirect and protocol-injection attacks.
import { routes } from "@/config/routes";

const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/;
const INTERNAL_ORIGIN = "https://internal.invalid";

function isSafeRelativeCandidate(candidate: string): boolean {
  if (!candidate || CONTROL_CHARS_REGEX.test(candidate)) {
    return false;
  }
  if (!candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\")) {
    return false;
  }
  if (/^\/%2f/i.test(candidate) || /%5c/i.test(candidate)) {
    return false;
  }
  return true;
}

/**
 * Extracts a single string value from Next.js `searchParams` values.
 */
export function readSingleQueryParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Validates `rawPath` strictly as a same-origin relative path (`/` prefix, no `//`, no `\`,
 * and no URL scheme) and falls back cleanly when untrusted input is supplied.
 */
export function sanitizeRedirectPath(
  rawPath: string | null | undefined,
  fallback: string = routes.public.home
): string {
  const safeFallback = isSafeRelativeCandidate(fallback) ? fallback : routes.public.home;

  if (typeof rawPath !== "string") {
    return safeFallback;
  }

  const trimmed = rawPath.trim();
  if (!isSafeRelativeCandidate(trimmed)) {
    return safeFallback;
  }

  try {
    const parsed = new URL(trimmed, INTERNAL_ORIGIN);
    if (parsed.origin !== INTERNAL_ORIGIN || parsed.username || parsed.password) {
      return safeFallback;
    }
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (!isSafeRelativeCandidate(normalized)) {
      return safeFallback;
    }
    return normalized;
  } catch {
    return safeFallback;
  }
}
