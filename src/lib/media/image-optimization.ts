// src/lib/media/image-optimization.ts
// Client-safe helper deciding whether an image src is eligible for Next.js /_next/image optimization.
import { PUBLIC_MEDIA_CDN_ORIGIN } from "@/config/brand";

const STATIC_OPTIMIZABLE_HOSTNAMES = new Set(["images.unsplash.com"]);
const WILDCARD_HOST_SUFFIXES = [".r2.dev", ".r2.cloudflarestorage.com", ".supabase.co"] as const;

function tryExtractHostname(rawUrl: string | undefined): string | null {
  if (!rawUrl || !rawUrl.trim()) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" ? parsed.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

function getConfiguredPublicHostnames(): ReadonlySet<string> {
  const hosts = new Set(STATIC_OPTIMIZABLE_HOSTNAMES);
  const envUrls = [
    PUBLIC_MEDIA_CDN_ORIGIN,
    process.env.NEXT_PUBLIC_R2_PUBLIC_URL,
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  ];
  for (const rawUrl of envUrls) {
    const hostname = tryExtractHostname(rawUrl);
    if (hostname) {
      hosts.add(hostname);
    }
  }
  return hosts;
}

/**
 * Returns `true` when `src` points to a local raster asset (`/images/...`) or an HTTPS host
 * configured in `next.config.ts` `images.remotePatterns`, avoiding runtime `Invalid src prop` errors
 * on SVGs, `data:`/`blob:` URIs, or unlisted hosts while enabling AVIF/WebP optimization everywhere else.
 */
export function isOptimizableImageSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) {
    return false;
  }

  const lower = trimmed.toLowerCase();
  if (lower.startsWith("data:") || lower.startsWith("blob:")) {
    return false;
  }

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    const pathWithoutQuery = lower.split(/[?#]/, 1)[0] ?? lower;
    return !pathWithoutQuery.endsWith(".svg");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (
    process.env.NODE_ENV !== "production" &&
    parsed.protocol === "http:" &&
    (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
    parsed.port === "54321"
  ) {
    return true;
  }

  if (parsed.protocol !== "https:") {
    return false;
  }

  const pathWithoutQuery = parsed.pathname.toLowerCase();
  if (pathWithoutQuery.endsWith(".svg")) {
    return false;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (getConfiguredPublicHostnames().has(hostname)) {
    return true;
  }

  return WILDCARD_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
}
