// src/server/actions/auth.actions.ts
// Validated Next.js Server Action clearing the caller's Supabase SSR session and redirecting to login.
"use server";

import { redirect } from "next/navigation";

import { routes } from "@/config/routes";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

/**
 * Signs out the active user session cookie scope and redirects cleanly to `routes.auth.login`.
 */
export async function signOutAction(): Promise<never> {
  try {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
  } catch {
    // Always complete local redirect cleanup even if upstream token revocation fails.
  }

  // Signal post-logout context so /auth/login Back navigation exits to "/" instead of bouncing into a protected route.
  redirect(`${routes.auth.login}?reason=signed_out`);
}
