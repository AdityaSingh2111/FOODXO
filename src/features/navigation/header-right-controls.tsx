// src/features/navigation/header-right-controls.tsx
// Right-hand header control cluster grouping NotificationBell, MobileAccountTrigger, and Account menu.
"use client";

import { useMemo } from "react";

import { HeaderAccountMenu } from "@/features/navigation/header-account-menu";
import { HeaderUiProvider } from "@/features/navigation/header-ui-context";
import { MobileAccountTrigger } from "@/features/navigation/mobile-account-trigger";
import { LazyNotificationBell } from "@/features/notifications/lazy-notification-bell";
import { cn } from "@/lib/utils/cn";

import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";

export interface HeaderRightControlsProps {
  readonly isAuthenticated: boolean;
  readonly userId?: string | null | undefined;
  readonly userName?: string | null | undefined;
  readonly userEmail?: string | null | undefined;
  readonly roles?: readonly MarketplaceAccountRole[] | undefined;
  readonly showNotifications: boolean;
  readonly accountOpen: boolean;
  readonly onAccountOpenChange: (open: boolean) => void;
  readonly collapsed: boolean;
  readonly headerAuthSlot?: React.ReactNode | undefined;
}

/** Shared right-aligned utility bar preserving touch targets across mobile and desktop header rows. */
export function HeaderRightControls({
  isAuthenticated,
  userId,
  userName,
  userEmail,
  roles = [],
  showNotifications,
  accountOpen,
  onAccountOpenChange,
  collapsed,
  headerAuthSlot,
}: HeaderRightControlsProps) {
  const headerUiValue = useMemo(
    () => ({ collapsed, accountOpen, onAccountOpenChange }),
    [collapsed, accountOpen, onAccountOpenChange]
  );

  if (headerAuthSlot !== undefined) {
    return (
      <HeaderUiProvider value={headerUiValue}>
        <div className="contents lg:order-6 lg:flex lg:shrink-0 lg:items-center lg:justify-end lg:gap-2.5">
          {headerAuthSlot}
        </div>
      </HeaderUiProvider>
    );
  }

  return (
    <div className="contents lg:order-6 lg:flex lg:shrink-0 lg:items-center lg:justify-end lg:gap-2.5">
      {isAuthenticated && userId && showNotifications ? (
        <div className="col-start-2 row-start-2 ml-2 shrink-0 justify-self-end lg:order-1 lg:ml-0">
          <LazyNotificationBell userId={userId} collapsed={false} />
        </div>
      ) : null}

      <div
        aria-hidden={collapsed || undefined}
        className={cn(
          "col-start-3 row-start-1 ml-2 shrink-0 justify-self-end transition-[max-height,opacity,margin] duration-[var(--duration-base)] ease-[var(--ease-standard)] motion-reduce:transition-none lg:hidden",
          collapsed
            ? "pointer-events-none mb-0 max-h-0 overflow-hidden opacity-0"
            : "mb-1.5 max-h-12 opacity-100"
        )}
      >
        <MobileAccountTrigger
          open={accountOpen}
          onOpenChange={onAccountOpenChange}
          isAuthenticated={isAuthenticated}
          userName={userName}
          userEmail={userEmail}
          roles={roles}
          collapsed={collapsed}
        />
      </div>

      <div className="hidden lg:order-4 lg:block">
        <HeaderAccountMenu
          isAuthenticated={isAuthenticated}
          userName={userName}
          userEmail={userEmail}
          roles={roles}
        />
      </div>
    </div>
  );
}
