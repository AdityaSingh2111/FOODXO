// src/features/navigation/client-shell-auth.tsx
// Client session-chrome hydrators used on Static/ISR routes so anonymous visits trigger zero requests.
"use client";

import { useEffect, useState } from "react";

import {
  ActiveOrderPillDockBridge,
  CompactMobileAuthCluster,
  HeaderAuthCluster,
} from "@/features/navigation/header-auth-controls";
import { hasDocumentSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";

import type { NavigationSessionResponse } from "@/lib/domain/public-shell.types";

const SIGNED_OUT_SESSION: NavigationSessionResponse = {
  authenticated: false,
  userId: null,
  userName: null,
  userEmail: null,
  roles: [],
  activeOrder: null,
};

const NAV_SESSION_ENDPOINT = "/api/navigation/session";
let inFlightSessionFetch: Promise<NavigationSessionResponse> | null = null;
let cachedClientSession: NavigationSessionResponse | null = null;

/** Clears cached client shell session snapshot (used strictly in deterministic unit tests). */
export function resetClientShellSessionCacheForTests(): void {
  inFlightSessionFetch = null;
  cachedClientSession = null;
}

async function fetchNavigationSessionOnce(): Promise<NavigationSessionResponse> {
  if (cachedClientSession) {
    return cachedClientSession;
  }
  if (!inFlightSessionFetch) {
    inFlightSessionFetch = fetch(NAV_SESSION_ENDPOINT, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return SIGNED_OUT_SESSION;
        const json = (await res.json()) as Partial<NavigationSessionResponse>;
        if (!json.authenticated || typeof json.userId !== "string") {
          return SIGNED_OUT_SESSION;
        }
        return {
          authenticated: true,
          userId: json.userId,
          userName: typeof json.userName === "string" ? json.userName : null,
          userEmail: typeof json.userEmail === "string" ? json.userEmail : null,
          roles: Array.isArray(json.roles) ? json.roles : [],
          activeOrder: json.activeOrder ?? null,
        };
      })
      .catch(() => SIGNED_OUT_SESSION)
      .then((snapshot) => {
        cachedClientSession = snapshot;
        inFlightSessionFetch = null;
        return snapshot;
      });
  }
  return inFlightSessionFetch;
}

function useClientNavigationSession(): NavigationSessionResponse {
  const [session, setSession] = useState<NavigationSessionResponse>(SIGNED_OUT_SESSION);

  useEffect(() => {
    let active = true;

    async function sync(): Promise<void> {
      if (!hasDocumentSupabaseAuthCookie()) {
        cachedClientSession = null;
        if (active) setSession(SIGNED_OUT_SESSION);
        return;
      }
      const next = await fetchNavigationSessionOnce();
      if (active) setSession(next);
    }

    void sync();

    const handleResume = () => {
      if (!hasDocumentSupabaseAuthCookie() && cachedClientSession !== null) {
        cachedClientSession = null;
        if (active) setSession(SIGNED_OUT_SESSION);
      }
    };
    window.addEventListener("focus", handleResume);
    window.addEventListener("pageshow", handleResume);
    return () => {
      active = false;
      window.removeEventListener("focus", handleResume);
      window.removeEventListener("pageshow", handleResume);
    };
  }, []);

  return session;
}

/** Client desktop/mobile-drawer auth cluster for cookie-free Static/ISR public routes. */
export function ClientDesktopHeaderAuth({
  showNotifications,
}: {
  readonly showNotifications: boolean;
}) {
  const session = useClientNavigationSession();
  return (
    <HeaderAuthCluster
      isAuthenticated={session.authenticated}
      userId={session.userId}
      userName={session.userName}
      userEmail={session.userEmail}
      roles={session.roles}
      showNotifications={showNotifications}
    />
  );
}

/** Client compact mobile auth cluster for cookie-free Static/ISR editorial routes. */
export function ClientCompactMobileAuth({
  showNotifications,
  showAccount,
}: {
  readonly showNotifications: boolean;
  readonly showAccount: boolean;
}) {
  const session = useClientNavigationSession();
  return (
    <CompactMobileAuthCluster
      isAuthenticated={session.authenticated}
      userId={session.userId}
      userName={session.userName}
      userEmail={session.userEmail}
      roles={session.roles}
      showNotifications={showNotifications}
      showAccount={showAccount}
    />
  );
}

/** Client active-order pill tracker for Static/ISR routes when an auth cookie exists. */
export function ClientActiveOrderPill({ enabled }: { readonly enabled: boolean }) {
  const session = useClientNavigationSession();
  if (!enabled || !session.authenticated || !session.activeOrder) {
    return null;
  }
  return <ActiveOrderPillDockBridge order={session.activeOrder} enabled />;
}
