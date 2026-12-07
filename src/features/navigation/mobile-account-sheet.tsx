// src/features/navigation/mobile-account-sheet.tsx
// Vaul BottomSheet account menu surfaced from MobileBottomNav with customer links, role portals, and sign out.
"use client";

import {
  Bell,
  CalendarDays,
  ChefHat,
  ChevronRight,
  LifeBuoy,
  LogIn,
  LogOut,
  MapPin,
  Receipt,
  Settings,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import Link from "next/link";

import { BrandSocialLinks } from "@/components/brand/brand-social-links";
import {
  Badge,
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
  Button,
  PendingActionLink,
  SubmitButton,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { InstallAppTrigger } from "@/features/pwa/install-app-trigger";
import { signOutAction } from "@/server/actions/auth.actions";

import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";

export interface MobileAccountSheetProps {
  /** Controlled open state of the Vaul bottom sheet. */
  readonly open: boolean;
  /** Callback invoked when open state changes. */
  readonly onOpenChange: (open: boolean) => void;
  /** Whether the visitor holds an authenticated session. */
  readonly isAuthenticated?: boolean | undefined;
  /** Signed-in full name shown prominently in the sheet header. */
  readonly userName?: string | null | undefined;
  /** Signed-in user email shown in the sheet description. */
  readonly userEmail?: string | null | undefined;
  /** Verified active roles unlocking Chef and Admin portal links. */
  readonly roles?: readonly MarketplaceAccountRole[] | undefined;
}

const SIGNED_IN_LINKS = [
  { label: "Your orders", href: routes.customer.orders, icon: Receipt },
  { label: "My Tiffins", href: routes.customer.subscriptions, icon: CalendarDays },
  { label: "Wallet & Credits", href: routes.customer.wallet, icon: Wallet },
  { label: "Notifications", href: routes.customer.notifications, icon: Bell },
  { label: "Saved addresses", href: routes.customer.addresses, icon: MapPin },
  { label: "Settings", href: routes.customer.settings, icon: Settings },
  { label: "Help & Support", href: routes.public.support, icon: LifeBuoy },
] as const;

const ROW_CLASS =
  "text-text-primary hover:text-primary active:bg-surface-muted/60 focus-visible:outline-focus-ring flex min-h-[48px] w-full items-center justify-between gap-3 px-1 py-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * Clean borderless bottom-sheet account menu launched from the mobile header avatar trigger.
 */
export function MobileAccountSheet({
  open,
  onOpenChange,
  isAuthenticated = true,
  userName,
  userEmail,
  roles = [],
}: MobileAccountSheetProps) {
  if (!open) return null;

  const isChef = isAuthenticated && roles.includes("chef");
  const isAdmin = isAuthenticated && roles.includes("admin");
  const trimmedName = userName?.trim() || null;
  const trimmedEmail = userEmail?.trim() || null;
  const closeSheet = () => onOpenChange(false);

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetContent data-testid="mobile-account-sheet">
        <BottomSheetHeader>
          <BottomSheetTitle className="truncate">
            {isAuthenticated
              ? (trimmedName ?? trimmedEmail ?? "Account")
              : `Welcome to ${brandConfig.name}`}
          </BottomSheetTitle>
          <BottomSheetDescription className="truncate">
            {isAuthenticated
              ? trimmedName && trimmedEmail
                ? trimmedEmail
                : "Manage orders, tiffins, and saved addresses."
              : "Sign in to track orders, save addresses, and manage daily tiffins."}
          </BottomSheetDescription>
        </BottomSheetHeader>

        {!isAuthenticated ? (
          <div className="py-1">
            <Button asChild size="md" className="w-full">
              <Link href={routes.auth.login} onClick={closeSheet}>
                <LogIn aria-hidden="true" className="size-4" />
                <span>Sign in</span>
              </Link>
            </Button>
          </div>
        ) : null}

        <nav
          aria-label="Mobile account links"
          className="divide-border-subtle/70 flex flex-col divide-y"
        >
          {(isAuthenticated
            ? SIGNED_IN_LINKS
            : [{ label: "Help & Support", href: routes.public.support, icon: LifeBuoy }]
          ).map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} onClick={closeSheet} className={ROW_CLASS}>
                <span className="inline-flex items-center gap-3">
                  <Icon aria-hidden="true" className="text-text-secondary size-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                <ChevronRight aria-hidden="true" className="text-text-tertiary size-4 shrink-0" />
              </Link>
            );
          })}

          {!isChef ? (
            <PendingActionLink
              href={routes.public.partner}
              onClick={closeSheet}
              className={ROW_CLASS}
            >
              <span className="inline-flex items-center gap-3">
                <ChefHat aria-hidden="true" className="text-primary size-4 shrink-0" />
                <span>Apply as a Home Chef</span>
              </span>
              <ChevronRight aria-hidden="true" className="text-text-tertiary size-4 shrink-0" />
            </PendingActionLink>
          ) : null}

          {isChef ? (
            <Link href={routes.chef.dashboard} onClick={closeSheet} className={ROW_CLASS}>
              <span className="inline-flex items-center gap-3">
                <ChefHat aria-hidden="true" className="text-primary size-4 shrink-0" />
                <span className="text-primary font-semibold">Chef Portal</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <Badge variant="accent">Chef</Badge>
                <ChevronRight aria-hidden="true" className="text-text-tertiary size-4 shrink-0" />
              </span>
            </Link>
          ) : null}

          {isAdmin ? (
            <Link href={routes.admin.dashboard} onClick={closeSheet} className={ROW_CLASS}>
              <span className="inline-flex items-center gap-3">
                <ShieldCheck aria-hidden="true" className="text-primary size-4 shrink-0" />
                <span className="text-primary font-semibold">Admin Portal</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <Badge variant="accent">Admin</Badge>
                <ChevronRight aria-hidden="true" className="text-text-tertiary size-4 shrink-0" />
              </span>
            </Link>
          ) : null}

          <div className="py-0.5">
            <InstallAppTrigger
              className="min-h-[48px] w-full justify-between px-1 py-3 text-sm"
              trailingSlot={
                <ChevronRight aria-hidden="true" className="text-text-tertiary size-4 shrink-0" />
              }
            />
          </div>

          {isAuthenticated ? (
            <form action={signOutAction} className="pt-1">
              <SubmitButton
                variant="ghost"
                size="md"
                pendingLabel="Signing out…"
                className="text-error hover:bg-error-bg min-h-[48px] w-full justify-start gap-3 px-1"
              >
                <LogOut aria-hidden="true" className="size-4" />
                <span>Sign out</span>
              </SubmitButton>
            </form>
          ) : null}
          <BrandSocialLinks className="border-border-subtle mt-2 border-t pt-2" />
        </nav>
      </BottomSheetContent>
    </BottomSheet>
  );
}
