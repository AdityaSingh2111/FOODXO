// src/app/notifications/page.tsx
// Authenticated notification inbox route (/notifications) outside transactional chrome.
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { NotificationsInboxView } from "@/features/notifications/notifications-inbox-view";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { getAuthorizedNotificationInbox } from "@/server/domains/notifications/notification-bus.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Notifications",
  description: "View your recent order updates, payment confirmations, and tiffin alerts.",
  canonicalPath: routes.customer.notifications,
  noIndex: true,
});

/** Authenticated `/notifications` full inbox page. */
export default async function NotificationsPage() {
  await requireAuthenticatedUser(routes.customer.notifications);
  const inbox = await getAuthorizedNotificationInbox({ limit: 50 });

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="editorial"
      mobileHeader={{
        title: "Notifications",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <NotificationsInboxView
        initialNotifications={inbox.notifications}
        initialUnreadCount={inbox.unreadCount}
      />
    </AuthenticatedMarketplaceShell>
  );
}
