// src/features/support/client-support-desk-slot.tsx
// Non-blocking /support client loader hydrating SupportTicketPanel only when an auth cookie exists.
"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import { hasDocumentSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";
import { getAuthorizedSupportDeskAction } from "@/server/actions/support.actions";

import type { SupportDeskContextView } from "@/lib/domain/support.types";

const SupportTicketPanel = dynamic(
  () => import("@/features/support/support-ticket-panel").then((mod) => mod.SupportTicketPanel),
  { ssr: false, loading: () => null }
);

/**
 * Keeps `/support` statically prerenderable while mounting the authenticated dispute desk cleanly
 * for signed-in visitors without blocking anonymous page loads.
 */
export function ClientSupportDeskSlot() {
  const [deskData, setDeskData] = useState<SupportDeskContextView | null>(null);

  useEffect(() => {
    if (!hasDocumentSupabaseAuthCookie()) {
      return;
    }

    let cancelled = false;
    void getAuthorizedSupportDeskAction()
      .then((res) => {
        if (!cancelled && res.ok) {
          setDeskData(res.data);
        }
      })
      .catch(() => {
        // Signed-out / expired sessions fail quietly while static help channels stay usable.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return deskData ? <SupportTicketPanel initialData={deskData} /> : null;
}
