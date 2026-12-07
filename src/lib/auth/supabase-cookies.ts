// src/lib/auth/supabase-cookies.ts
// Client-safe helpers detecting Supabase SSR auth cookies by name and matching eligible public routes.

const STANDARD_AUTH_COOKIE_PATTERN = /^sb-[a-z0-9_-]+-auth-token(?:\.\d+)?$/i;
const LEGACY_AUTH_COOKIE_NAMES = new Set(["sb-access-token", "sb-refresh-token"]);

const EXACT_PUBLIC_PROXY_ROUTES = new Set<string>([
  "/",
  "/kitchens",
  "/tiffins",
  "/partner",
  "/support",
  "/privacy-policy",
  "/terms",
  "/refund-policy",
  "/food-safety",
  "/offline",
  "/manifest.webmanifest",
]);

const PUBLIC_PROXY_PREFIXES = ["/kitchens/", "/localities/", "/tiffins/"] as const;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizePathname(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

/**
 * Returns `true` when a single cookie name matches Supabase SSR standard, chunked (`.0`, `.1`),
 * legacy, or custom-prefixed authentication cookie names.
 */
export function isSupabaseAuthCookieName(
  name: string,
  customCookieNames: readonly string[] = []
): boolean {
  if (STANDARD_AUTH_COOKIE_PATTERN.test(name) || LEGACY_AUTH_COOKIE_NAMES.has(name)) {
    return true;
  }

  for (const rawPrefix of customCookieNames) {
    const prefix = rawPrefix.trim();
    if (!prefix) continue;
    const pattern = new RegExp(`^${escapeRegExp(prefix)}(?:\\.\\d+)?$`);
    if (pattern.test(name)) {
      return true;
    }
  }

  return false;
}

/**
 * Returns `true` when at least one request cookie name matches Supabase SSR standard,
 * chunked (`.0`, `.1`), legacy, or custom-prefixed authentication cookie names.
 * Inspects cookie names only — never reads or logs cookie values.
 */
export function hasSupabaseAuthCookie(
  cookies: ReadonlyArray<{ readonly name: string }>,
  customCookieNames: readonly string[] = []
): boolean {
  return cookies.some((cookie) => isSupabaseAuthCookieName(cookie.name, customCookieNames));
}

/**
 * Returns `true` exclusively for eligible public read/marketing routes where anonymous requests
 * without auth cookies can skip Supabase Auth network calls safely.
 */
export function isEligiblePublicProxyRoute(pathname: string): boolean {
  const normalized = normalizePathname(pathname);
  if (EXACT_PUBLIC_PROXY_ROUTES.has(normalized)) {
    return true;
  }
  return PUBLIC_PROXY_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

/**
 * Client-safe inspection of `document.cookie` names (never reads values) to avoid
 * session hydration network requests for anonymous visitors on Static/ISR pages.
 */
export function hasDocumentSupabaseAuthCookie(customCookieNames: readonly string[] = []): boolean {
  if (typeof document === "undefined" || !document.cookie) {
    return false;
  }
  const cookieNames = document.cookie
    .split(";")
    .map((part) => part.split("=")[0]?.trim() ?? "")
    .filter((name) => name.length > 0)
    .map((name) => ({ name }));
  return hasSupabaseAuthCookie(cookieNames, customCookieNames);
}
