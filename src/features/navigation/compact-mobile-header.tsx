// src/features/navigation/compact-mobile-header.tsx
// Compact 56px mobile header (<1024px) for consumer-tab, transactional, and editorial chrome modes.
"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { BrandLogo } from "@/components/brand/brand-logo";
import { PendingActionLink } from "@/components/ui/pending-action-link";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { MobileAccountTrigger } from "@/features/navigation/mobile-account-trigger";
import { LazyNotificationBell } from "@/features/notifications/lazy-notification-bell";
import { useIsBelowLgViewport } from "@/lib/utils/viewport";

import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";

export type MobileChromeMode = "discovery" | "consumer-tab" | "transactional" | "editorial";

export interface MobileHeaderConfig {
  /** Concise title rendered in the 56px mobile bar (`<p>` so page keeps a single `<h1>`). */
  readonly title: string;
  /** Optional back destination rendering a 44x44 left back link. */
  readonly backHref?: string | undefined;
  /** Accessible label for the left back link; defaults to `"Back"`. */
  readonly backLabel?: string | undefined;
  /** Controls right-side `MobileAccountTrigger`; defaults to `true` except `"transactional"`. */
  readonly showAccount?: boolean | undefined;
  /** Optional right-aligned single action (e.g., Help link or Apply CTA). */
  readonly rightSlot?: React.ReactNode | undefined;
}

/**
 * Resolves chrome-aware `<main>` bottom padding so routes clear active bottom navigation,
 * floating docks, or sticky CTA bars without dead spacing on utility/editorial pages.
 */
export function resolveMainBottomPadding(
  chromeMode: MobileChromeMode,
  hasFloatingDock: boolean,
  hasStickyActionBar: boolean
): string {
  if (chromeMode === "discovery" || chromeMode === "consumer-tab") {
    return hasFloatingDock ? "pb-36 lg:pb-12" : "pb-24 lg:pb-12";
  }
  if (chromeMode === "transactional") {
    return hasStickyActionBar ? "pb-24 lg:pb-12" : "pb-8 lg:pb-12";
  }
  return "pb-6 lg:pb-12";
}

/**
 * Resolves the mobile compact header configuration for non-discovery routes, returning `null`
 * when a route explicitly suppresses the shell header (`mobileHeader === false`).
 */
export function resolveMobileHeaderConfig(
  chromeMode: Exclude<MobileChromeMode, "discovery">,
  mobileHeader: MobileHeaderConfig | false | undefined
): MobileHeaderConfig | null {
  if (mobileHeader === false) return null;
  if (mobileHeader) return mobileHeader;
  return chromeMode === "consumer-tab"
    ? { title: brandConfig.name, showAccount: true }
    : { title: brandConfig.name, backHref: routes.public.home };
}

export interface CompactMobileHeaderProps {
  readonly mode: Exclude<MobileChromeMode, "discovery">;
  readonly config: MobileHeaderConfig;
  readonly isAuthenticated: boolean;
  readonly userId?: string | null | undefined;
  readonly userName?: string | null | undefined;
  readonly userEmail?: string | null | undefined;
  readonly roles?: readonly MarketplaceAccountRole[] | undefined;
  readonly authSlot?: React.ReactNode | undefined;
}

/**
 * Sticky 56px (`h-14`) mobile-only header replacing the 113px search/location bar on
 * `"consumer-tab"`, `"transactional"`, and `"editorial"` routes.
 */
export function CompactMobileHeader({
  mode,
  config,
  isAuthenticated,
  userId,
  userName,
  userEmail,
  roles = [],
  authSlot,
}: CompactMobileHeaderProps) {
  const [accountOpen, setAccountOpen] = useState(false);
  const isBelowLg = useIsBelowLgViewport();
  const showAccount = config.showAccount ?? mode !== "transactional";
  const showBell = isAuthenticated && Boolean(userId) && mode !== "transactional";
  const showEditorialMark = !config.backHref && mode === "editorial";

  return (
    <header
      data-testid="compact-mobile-header"
      data-chrome-mode={mode}
      aria-hidden={!isBelowLg || undefined}
      className="border-border-subtle bg-surface/95 sticky top-0 z-[var(--z-sticky)] w-full border-b pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {config.backHref ? (
            <PendingActionLink
              href={config.backHref}
              aria-label={config.backLabel ?? "Back"}
              spinnerPlacement="replace"
              className="text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring inline-flex size-[var(--control-hit-size)] shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
            </PendingActionLink>
          ) : showEditorialMark ? (
            <Link
              href={routes.public.home}
              aria-label={brandConfig.name}
              className="focus-visible:outline-focus-ring inline-flex size-[var(--control-hit-size)] shrink-0 items-center justify-center rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <BrandLogo variant="icon" size="sm" decorative />
            </Link>
          ) : null}

          <p
            className={
              config.backHref || showEditorialMark
                ? "font-display text-text-primary min-w-0 truncate text-base font-bold tracking-tight"
                : "font-display text-text-primary min-w-0 truncate pl-1 text-base font-bold tracking-tight"
            }
          >
            {config.title}
          </p>
        </div>

        {config.rightSlot || showAccount || showBell || authSlot ? (
          <div className="flex shrink-0 items-center gap-1.5">
            {config.rightSlot}
            {authSlot !== undefined ? (
              authSlot
            ) : (
              <>
                {showBell && userId ? <LazyNotificationBell userId={userId} /> : null}
                {showAccount ? (
                  <MobileAccountTrigger
                    open={accountOpen}
                    onOpenChange={setAccountOpen}
                    isAuthenticated={isAuthenticated}
                    userName={userName}
                    userEmail={userEmail}
                    roles={roles}
                  />
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </div>
    </header>
  );
}

/**
 * Compact 44px Help link tailored for transactional mobile subheader `rightSlot` actions.
 */
export function MobileHeaderHelpLink() {
  return (
    <Link
      href={routes.public.support}
      className="text-primary hover:bg-primary-subtle focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center rounded-[var(--radius-md)] px-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      Help
    </Link>
  );
}
