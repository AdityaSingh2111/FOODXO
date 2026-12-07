// src/lib/pwa/pwa-platform.ts
// Pure PWA platform classifier, storage key derivations from brandConfig, and shared store types.
import { brandConfig } from "@/config/brand";

export type PwaPlatform =
  "android-chromium" | "ios-safari" | "ios-webview" | "macos-safari" | "desktop-chromium" | "other";

export type PwaInstallOutcome = "accepted" | "dismissed" | "unavailable";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: readonly string[];
  prompt: () => Promise<void>;
  readonly userChoice: Promise<{ readonly outcome: "accepted" | "dismissed" }>;
}

export interface PwaInstallState {
  readonly platform: PwaPlatform;
  readonly isStandalone: boolean;
  readonly isDismissed: boolean;
  readonly isEngaged: boolean;
  readonly hasNativePrompt: boolean;
  readonly isGuideOpen: boolean;
  readonly isInstalled: boolean;
  readonly isPrompting: boolean;
}

const BRAND_SLUG =
  brandConfig.shortName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "app";

export const PWA_DISMISS_UNTIL_STORAGE_KEY = `${BRAND_SLUG}.pwa.dismissed_until`;
export const PWA_SESSION_VIEWS_STORAGE_KEY = `${BRAND_SLUG}.pwa.session_views`;
export const PWA_SESSION_START_STORAGE_KEY = `${BRAND_SLUG}.pwa.session_started_at`;
export const PWA_SESSION_LAST_PATH_STORAGE_KEY = `${BRAND_SLUG}.pwa.last_path`;
export const PWA_STORE_CHANGE_EVENT = `${BRAND_SLUG}:pwa-install-change`;
export const PWA_LAUNCH_SPLASH_STORAGE_KEY = "marketplace_launch_splash_seen_v1";
export const PWA_BOOT_SPLASH_ATTR = "data-pwa-splash";
export const PWA_BOOT_SPLASH_START_ATTR = "data-pwa-splash-start";

export const PWA_DISPLAY_MODE_QUERIES = [
  "(display-mode: standalone)",
  "(display-mode: minimal-ui)",
  "(display-mode: fullscreen)",
  "(display-mode: window-controls-overlay)",
] as const;

export const PWA_BOOT_SKIP_PATH_PREFIXES = ["/auth/callback"] as const;

export const PWA_DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
export const PWA_ENGAGEMENT_DELAY_MS = 25_000;
export const PWA_ENGAGEMENT_MIN_VIEWS = 2;

export const PWA_SERVER_SNAPSHOT: PwaInstallState = {
  platform: "other",
  isStandalone: false,
  isDismissed: false,
  isEngaged: false,
  hasNativePrompt: false,
  isGuideOpen: false,
  isInstalled: false,
  isPrompting: false,
};

const IOS_WEBVIEW_PATTERN =
  /crios|fxios|edgios|opios|gsa|duckduckgo|instagram|fban|fbav|fb_iab|whatsapp|micromessenger|line\/|linkedinapp|twitter|snapchat|\bwv\b/i;

/**
 * Classifies a visitor's browser deterministically for tailored PWA install flows.
 */
export function detectPwaPlatform(
  userAgent: string,
  platform = "",
  maxTouchPoints = 0
): PwaPlatform {
  const ua = userAgent || "";
  const isMacContext = /mac/i.test(platform) || /macintosh|mac os x/i.test(ua);
  const isIpadDesktopMode = isMacContext && maxTouchPoints > 1;
  const isIos = /iphone|ipad|ipod/i.test(ua) || isIpadDesktopMode;

  if (isIos) {
    const hasSafariToken = /safari/i.test(ua);
    return !hasSafariToken || IOS_WEBVIEW_PATTERN.test(ua) ? "ios-webview" : "ios-safari";
  }

  if (/android/i.test(ua)) {
    if (/firefox|fxios/i.test(ua)) return "other";
    return /chrome|chromium|edga|samsungbrowser|brave|opr\//i.test(ua)
      ? "android-chromium"
      : "other";
  }

  if (isMacContext && /safari/i.test(ua) && !/chrome|chromium|edg|opr|opera|firefox/i.test(ua)) {
    return "macos-safari";
  }

  if (/chrome|chromium|edg|brave|opr\//i.test(ua) && !/firefox/i.test(ua)) {
    return "desktop-chromium";
  }

  return "other";
}

/** Reads a numeric timestamp or counter from Web Storage with private-mode fallback. */
export function readPwaStorageNumber(
  storage: "local" | "session",
  key: string,
  fallback: number
): number {
  if (typeof window === "undefined") return fallback;
  try {
    const raw =
      storage === "local" ? window.localStorage.getItem(key) : window.sessionStorage.getItem(key);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return fallback;
  }
}

/** Writes a string value to Web Storage cleanly without throwing in restricted browser modes. */
export function writePwaStorageItem(
  storage: "local" | "session",
  key: string,
  value: string
): void {
  if (typeof window === "undefined") return;
  try {
    if (storage === "local") {
      window.localStorage.setItem(key, value);
    } else {
      window.sessionStorage.setItem(key, value);
    }
  } catch {
    // Private browsing or quota errors fall back to in-memory store flags.
  }
}
