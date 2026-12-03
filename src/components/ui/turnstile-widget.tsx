// src/components/ui/turnstile-widget.tsx
// Lightweight explicit-render Cloudflare Turnstile widget; no-ops gracefully when site key is unset.
"use client";

import { useEffect, useRef } from "react";

import { getClientEnv } from "@/config/env.client";

interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      readonly sitekey: string;
      readonly action?: string | undefined;
      readonly theme?: "light" | "dark" | "auto";
      readonly callback: (token: string) => void;
      readonly "expired-callback"?: () => void;
      readonly "error-callback"?: () => void;
    }
  ): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export interface TurnstileWidgetProps {
  /** Cloudflare analytics/verification action label (e.g., "login", "signup", "partner_apply"). */
  readonly action?: string | undefined;
  /** Increment to reset an expired/consumed widget token after form errors. */
  readonly resetKey?: number | undefined;
  /** Invoked when a fresh verification token is issued. */
  readonly onToken: (token: string) => void;
  /** Invoked when an issued token expires before submission. */
  readonly onExpire?: (() => void) | undefined;
  /** Invoked when Cloudflare Turnstile fails to initialize. */
  readonly onError?: (() => void) | undefined;
  readonly className?: string | undefined;
}

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise: Promise<void> | null = null;

function ensureTurnstileScriptLoaded(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Turnstile script error")), {
        once: true,
      });
      return;
    }

    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Turnstile script error"));
    document.head.appendChild(script);
  });

  return scriptPromise;
}

/**
 * Renders Cloudflare Turnstile when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is configured; renders
 * nothing in dev/tests when unset so existing auth & onboarding forms stay friction-free.
 */
export function TurnstileWidget({
  action,
  resetKey = 0,
  onToken,
  onExpire,
  onError,
  className,
}: TurnstileWidgetProps) {
  const siteKey = getClientEnv().NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onToken, onExpire, onError });

  useEffect(() => {
    callbacksRef.current = { onToken, onExpire, onError };
  }, [onToken, onExpire, onError]);

  useEffect(() => {
    if (!siteKey || !containerRef.current) return;
    let cancelled = false;

    void ensureTurnstileScriptLoaded()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          ...(action ? { action } : {}),
          theme: "light",
          callback: (token) => callbacksRef.current.onToken(token),
          "expired-callback": () => callbacksRef.current.onExpire?.(),
          "error-callback": () => callbacksRef.current.onError?.(),
        });
      })
      .catch(() => {
        if (!cancelled) callbacksRef.current.onError?.();
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action]);

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetKey]);

  if (!siteKey) return null;

  return <div ref={containerRef} data-testid="turnstile-widget" className={className} />;
}
