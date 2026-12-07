// src/features/notifications/lazy-notification-bell.tsx
// Shared dynamic boundary keeping NotificationBell and @supabase/supabase-js out of public anonymous bundles.
"use client";

import dynamic from "next/dynamic";

/**
 * Dynamically imports `NotificationBell` on the client only when an authenticated user renders it.
 */
export const LazyNotificationBell = dynamic(
  () => import("@/features/notifications/notification-bell").then((mod) => mod.NotificationBell),
  { ssr: false, loading: () => null }
);
