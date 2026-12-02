// src/lib/config/site-url.ts
// Pure canonical site origin and public HTTPS media URL sanitizers.

/**
 * Validates a candidate site URL and returns its canonical origin (plus optional non-trailing pathname)
 * with no trailing slash. Rejects malformed URLs, embedded credentials, and non-HTTP(S) protocols.
 */
export function normalizeCanonicalSiteUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid canonical site URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported site URL protocol "${parsed.protocol}"; expected https or http.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("Canonical site URL must not include embedded credentials.");
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${normalizedPath}`;
}

/**
 * Validates that an image URL is a safe public `https://` asset URL and never leaks private `/kyc/` paths.
 */
export function sanitizePublicHttpsImageUrl(rawUrl: string | null | undefined): string | null {
  if (typeof rawUrl !== "string") {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("kyc/") || lower.includes("/kyc/") || trimmed.includes("..")) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.pathname.includes("//") ||
      parsed.pathname.toLowerCase().includes("/kyc/")
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
