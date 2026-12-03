// src/server/security/request-meta.ts
// Safe extraction of client IP addresses, hashed identifiers, and request headers for security controls.
import "server-only";

import { createHash } from "node:crypto";

import { headers } from "next/headers";

export interface HeaderLookup {
  get(name: string): string | null;
}

const VALID_IP_SEGMENT = /^[a-fA-F0-9:.]{2,64}$/;

function sanitizeIpCandidate(raw: string | null): string | null {
  if (!raw) return null;
  const firstHop = raw.split(",")[0]?.trim() ?? "";
  if (!firstHop || firstHop.length > 64) return null;
  return VALID_IP_SEGMENT.test(firstHop) ? firstHop : null;
}

/**
 * Extracts caller IP address cleanly from platform proxy headers (`x-vercel-forwarded-for`,
 * `cf-connecting-ip`, first `x-forwarded-for` hop, `x-real-ip`), returning `"unknown"` if absent.
 */
export function extractClientIpFromHeaders(headerSource: HeaderLookup | null | undefined): string {
  if (!headerSource) return "unknown";

  const candidates = [
    headerSource.get("x-vercel-forwarded-for"),
    headerSource.get("cf-connecting-ip"),
    headerSource.get("x-forwarded-for"),
    headerSource.get("x-real-ip"),
  ];

  for (const candidate of candidates) {
    const clean = sanitizeIpCandidate(candidate);
    if (clean) return clean;
  }

  return "unknown";
}

/** One-way short SHA-256 hash so emails or user IDs are never stored verbatim in Redis keys. */
export function hashRateLimitIdentifier(value: string): string {
  return createHash("sha256").update(value.trim().toLowerCase(), "utf8").digest("hex").slice(0, 16);
}

/** Safely reads Next.js request headers in Server Actions without crashing non-request test harnesses. */
export async function readRequestHeadersSafe(): Promise<HeaderLookup | null> {
  try {
    return await headers();
  } catch {
    return null;
  }
}
