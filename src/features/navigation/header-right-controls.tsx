// src/features/navigation/header-right-controls.tsx
// Right-hand header control cluster grouping NotificationBell, MobileAccountTrigger, Cart, and Account menu.
"use client";

import { useMemo } from "react";

import { HeaderAccountMenu } from "@/features/navigation/header-account-menu";
import { HeaderCartButton } from "@/features/navigation/header-cart-button";
import { HeaderUiProvider } from "@/features/navigation/header-ui-context";
import { MobileAccountTrigger } from "@/features/navigation/mobile-account-trigger";
import { LazyNotificationBell } from "@/features/notifications/lazy-notification-bell";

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
  readonly cartOpen: boolean;
  readonly onOpenCart: () => void;
  readonly cartCount: number;
  readonly cartBumpKey: number;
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
  cartOpen,
  onOpenCart,
  cartCount,
  cartBumpKey,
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
        <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2 lg:order-6">
          {headerAuthSlot}
          <div className="order-3">
            <HeaderCartButton
              count={cartCount}
              bumpKey={cartBumpKey}
              open={cartOpen}
              collapsed={collapsed}
              onClick={onOpenCart}
            />
          </div>
        </div>
      </HeaderUiProvider>
    );
  }

  return (
    <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2 lg:order-6">
      {isAuthenticated && userId && showNotifications ? (
        <LazyNotificationBell userId={userId} collapsed={collapsed} />
      ) : null}

      <MobileAccountTrigger
        open={accountOpen}
        onOpenChange={onAccountOpenChange}
        isAuthenticated={isAuthenticated}
        userName={userName}
        userEmail={userEmail}
        roles={roles}
        collapsed={collapsed}
      />

      <HeaderCartButton
        count={cartCount}
        bumpKey={cartBumpKey}
        open={cartOpen}
        collapsed={collapsed}
        onClick={onOpenCart}
      />

      <div className="hidden lg:block">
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
