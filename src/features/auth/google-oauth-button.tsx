// src/features/auth/google-oauth-button.tsx
// Zero-dependency Google OAuth button initiating Supabase PKCE redirect with sanitized next path.
"use client";

import { useState } from "react";

import { Button } from "@/components/ui";
import { routes } from "@/config/routes";
import { mapAuthErrorMessage } from "@/features/auth/auth-errors";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

export interface GoogleOAuthButtonProps {
  /** Candidate relative destination URL preserved cleanly through `/auth/callback`. */
  readonly nextPath?: string | undefined;
  /** Optional error callback surfaced inline on the parent auth card. */
  readonly onError?: ((message: string | null) => void) | undefined;
}

/**
 * Full-width 48px OAuth button rendering the official Google G SVG mark and calling
 * `supabase.auth.signInWithOAuth({ provider: "google", options: { queryParams: { prompt: "select_account" } } })`.
 */
export function GoogleOAuthButton({ nextPath, onError }: GoogleOAuthButtonProps) {
  const [isRedirecting, setIsRedirecting] = useState(false);

  async function handleGoogleSignIn() {
    if (isRedirecting) return;
    onError?.(null);
    setIsRedirecting(true);

    try {
      const safeNext = sanitizeRedirectPath(nextPath, routes.public.home);
      const callbackPath = `${routes.auth.callback}?next=${encodeURIComponent(safeNext)}`;
      const redirectTo =
        typeof window !== "undefined" ? `${window.location.origin}${callbackPath}` : callbackPath;

      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: { prompt: "select_account" },
        },
      });

      if (error) {
        onError?.(mapAuthErrorMessage(error, "oauth"));
        setIsRedirecting(false);
      }
    } catch (caughtError: unknown) {
      onError?.(mapAuthErrorMessage(caughtError, "oauth"));
      setIsRedirecting(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      isLoading={isRedirecting}
      onClick={() => void handleGoogleSignIn()}
      className="border-border bg-bg hover:bg-surface-muted text-text-primary w-full justify-center gap-3 font-semibold shadow-xs"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0">
        <path
          fill="#4285F4"
          d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.87c2.26-2.08 3.55-5.15 3.55-8.87Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.87-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.09A12 12 0 0 0 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.29V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.09Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4 3.09C6.22 6.86 8.87 4.75 12 4.75Z"
        />
      </svg>
      <span>{isRedirecting ? "Connecting to Google..." : "Continue with Google"}</span>
    </Button>
  );
}
