// src/features/navigation/async-shell-chrome.tsx
// Non-blocking async Server Components streaming optional session identity and active order pills.
import { cookies } from "next/headers";

import {
  ActiveOrderPillDockBridge,
  CompactMobileAuthCluster,
  HeaderAuthCluster,
} from "@/features/navigation/header-auth-controls";
import { hasSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";
import { getOptionalNavigationSession } from "@/server/auth/session";
import { getOptionalCustomerActiveOrder } from "@/server/domains/orders/customer-order-tracker.service";

async function readHasAuthCookie(): Promise<boolean> {
  const cookieStore = await cookies().catch(() => null);
  return hasSupabaseAuthCookie(cookieStore?.getAll() ?? []);
}

/** Streams resolved navigation session roles and NotificationBell into desktop/discovery headers. */
export async function AsyncDesktopHeaderAuth({
  showNotifications,
}: {
  readonly showNotifications: boolean;
}) {
  let session = null;
  try {
    if (await readHasAuthCookie()) {
      session = await getOptionalNavigationSession();
    }
  } catch {
    session = null;
  }
  return (
    <HeaderAuthCluster
      isAuthenticated={session !== null}
      userId={session?.userId ?? null}
      userName={session?.fullName ?? null}
      userEmail={session?.email ?? null}
      roles={session?.roles ?? []}
      showNotifications={showNotifications}
    />
  );
}

/** Streams compact mobile header NotificationBell and account drawer trigger via Suspense. */
export async function AsyncCompactMobileAuth({
  showNotifications,
  showAccount,
}: {
  readonly showNotifications: boolean;
  readonly showAccount: boolean;
}) {
  let session = null;
  try {
    if (await readHasAuthCookie()) {
      session = await getOptionalNavigationSession();
    }
  } catch {
    session = null;
  }
  return (
    <CompactMobileAuthCluster
      isAuthenticated={session !== null}
      userId={session?.userId ?? null}
      userName={session?.fullName ?? null}
      userEmail={session?.email ?? null}
      roles={session?.roles ?? []}
      showNotifications={showNotifications}
      showAccount={showAccount}
    />
  );
}

/** Streams active customer delivery tracker pill cleanly without delaying initial document flush. */
export async function AsyncActiveOrderPill({ enabled }: { readonly enabled: boolean }) {
  let activeOrder = null;
  try {
    activeOrder =
      enabled && (await readHasAuthCookie()) ? await getOptionalCustomerActiveOrder() : null;
  } catch {
    activeOrder = null;
  }
  return <ActiveOrderPillDockBridge order={activeOrder} enabled={enabled} />;
}
