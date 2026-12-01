// src/features/navigation/mobile-account-sheet.tsx
// Vaul BottomSheet account menu surfaced from MobileBottomNav with customer links, role portals, and sign out.
"use client";

import { CalendarDays, ChefHat, LifeBuoy, LogOut, MapPin, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import {
  Badge,
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
  Button,
  SubmitButton,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { signOutAction } from "@/server/actions/auth.actions";

import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";

export interface MobileAccountSheetProps {
  /** Controlled open state of the Vaul bottom sheet. */
  readonly open: boolean;
  /** Callback invoked when open state changes. */
  readonly onOpenChange: (open: boolean) => void;
  /** Signed-in full name shown prominently in the sheet header. */
  readonly userName?: string | null | undefined;
  /** Signed-in user email shown in the sheet description. */
  readonly userEmail?: string | null | undefined;
  /** Verified active roles unlocking Chef and Admin portal links. */
  readonly roles?: readonly MarketplaceAccountRole[] | undefined;
}

const ACCOUNT_SHEET_LINKS = [
  { label: "My Tiffins", href: routes.customer.subscriptions, icon: CalendarDays },
  { label: "Saved addresses", href: routes.customer.addresses, icon: MapPin },
  { label: "Help & Support", href: routes.public.support, icon: LifeBuoy },
] as const;

/**
 * Mobile bottom-sheet account drawer providing customer navigation, role-gated portals, and sign out.
 */
export function MobileAccountSheet({
  open,
  onOpenChange,
  userName,
  userEmail,
  roles = [],
}: MobileAccountSheetProps) {
  const isChef = roles.includes("chef");
  const isAdmin = roles.includes("admin");
  const trimmedName = userName?.trim() || null;
  const trimmedEmail = userEmail?.trim() || null;
  const closeSheet = () => onOpenChange(false);

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetContent>
        <BottomSheetHeader>
          <BrandLogo variant="full" size="sm" decorative className="mb-1" />
          <BottomSheetTitle>Your {brandConfig.name} account</BottomSheetTitle>
          {trimmedName ? (
            <p className="text-text-primary truncate text-base font-semibold">{trimmedName}</p>
          ) : null}
          <BottomSheetDescription className="truncate">
            {trimmedEmail ?? "Manage delivery addresses, orders, and portals."}
          </BottomSheetDescription>
        </BottomSheetHeader>

        <nav aria-label="Mobile account links" className="flex flex-col gap-2">
          {ACCOUNT_SHEET_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <Button
                key={item.href}
                asChild
                variant="outline"
                size="md"
                className="w-full justify-start gap-2.5"
              >
                <Link href={item.href} onClick={closeSheet}>
                  <Icon aria-hidden="true" className="size-4" />
                  <span>{item.label}</span>
                </Link>
              </Button>
            );
          })}

          {isChef ? (
            <Button asChild variant="secondary" size="md" className="w-full justify-between">
              <Link href={routes.chef.dashboard} onClick={closeSheet}>
                <span className="inline-flex items-center gap-2.5">
                  <ChefHat aria-hidden="true" className="size-4" />
                  <span>Chef Portal</span>
                </span>
                <Badge variant="accent">Chef</Badge>
              </Link>
            </Button>
          ) : null}

          {isAdmin ? (
            <Button asChild variant="secondary" size="md" className="w-full justify-between">
              <Link href={routes.admin.dashboard} onClick={closeSheet}>
                <span className="inline-flex items-center gap-2.5">
                  <ShieldCheck aria-hidden="true" className="size-4" />
                  <span>Admin Portal</span>
                </span>
                <Badge variant="accent">Admin</Badge>
              </Link>
            </Button>
          ) : null}

          <form action={signOutAction} className="border-border-subtle border-t pt-2">
            <SubmitButton
              variant="ghost"
              size="md"
              pendingLabel="Signing out…"
              className="text-error hover:bg-error-bg w-full justify-start gap-2.5"
            >
              <LogOut aria-hidden="true" className="size-4" />
              <span>Sign out</span>
            </SubmitButton>
          </form>
        </nav>
      </BottomSheetContent>
    </BottomSheet>
  );
}
