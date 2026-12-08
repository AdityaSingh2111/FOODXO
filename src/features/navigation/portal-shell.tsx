// src/features/navigation/portal-shell.tsx
// Shared responsive shell for role-gated Chef and Admin portals backed by NavigationShell.
"use client";

import {
  CalendarClock,
  ChefHat,
  ClipboardList,
  CreditCard,
  IndianRupee,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MapPin,
  MapPinned,
  Megaphone,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Users,
  Utensils,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandLogo } from "@/components/brand/brand-logo";
import { OfflineGuardBanner } from "@/components/patterns";
import { NavigationShell, SubmitButton } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { NotificationBell } from "@/features/notifications/notification-bell";
import { signOutAction } from "@/server/actions/auth.actions";

import type { NavigationItem } from "@/components/ui";

export type PortalIconKey =
  | "overview"
  | "prep"
  | "menu"
  | "schedules"
  | "orders"
  | "payments"
  | "partners"
  | "demand"
  | "localities"
  | "broadcasts"
  | "refunds"
  | "payouts"
  | "promos"
  | "support"
  | "config"
  | "chef";

export interface PortalNavDescriptor {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly iconKey: PortalIconKey;
}

export interface PortalShellProps {
  /** Authenticated operator's auth/profile UUID powering live NotificationBell alerts. */
  readonly userId?: string | undefined;
  /** Portal banner title shown in desktop sidebar and tablet mobile header. */
  readonly portalTitle: string;
  /** Concise single-word role label shown on narrow mobile viewports (`< sm`). */
  readonly mobileRoleLabel?: string | undefined;
  /** Shows a compact AAL2 MFA shield badge inside the portal header bar. */
  readonly showAal2Badge?: boolean | undefined;
  /** Portal home href linked from `portalTitle`. */
  readonly homeHref: string;
  /** Role-specific navigation entries resolved server-side. */
  readonly navItems: readonly PortalNavDescriptor[];
  /** Accessible landmark label prefix. */
  readonly navAriaLabel: string;
  /** Authenticated portal body content. */
  readonly children: React.ReactNode;
}

const PORTAL_ICONS: Record<PortalIconKey, React.ReactNode> = {
  overview: <LayoutDashboard strokeWidth={1.9} className="size-[19px]" />,
  prep: <ClipboardList strokeWidth={1.9} className="size-[19px]" />,
  menu: <Utensils strokeWidth={1.9} className="size-[19px]" />,
  schedules: <CalendarClock strokeWidth={1.9} className="size-[19px]" />,
  orders: <ShoppingBag strokeWidth={1.9} className="size-[19px]" />,
  payments: <CreditCard strokeWidth={1.9} className="size-[19px]" />,
  partners: <Users strokeWidth={1.9} className="size-[19px]" />,
  demand: <MapPin strokeWidth={1.9} className="size-[19px]" />,
  localities: <MapPinned strokeWidth={1.9} className="size-[19px]" />,
  broadcasts: <Megaphone strokeWidth={1.9} className="size-[19px]" />,
  refunds: <RotateCcw strokeWidth={1.9} className="size-[19px]" />,
  payouts: <IndianRupee strokeWidth={1.9} className="size-[19px]" />,
  promos: <Tag strokeWidth={1.9} className="size-[19px]" />,
  support: <LifeBuoy strokeWidth={1.9} className="size-[19px]" />,
  config: <Settings strokeWidth={1.9} className="size-[19px]" />,
  chef: <ChefHat strokeWidth={1.9} className="size-[19px]" />,
};

function isPortalRouteActive(pathname: string, href: string, homeHref: string): boolean {
  if (href === homeHref) {
    return pathname === homeHref;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Shared portal layout shell adapting cleanly between a 52px mobile header + bottom navigation
 * and a 1024px+ desktop sidebar, mounting `OfflineGuardBanner` and `signOutAction`.
 */
export function PortalShell({
  userId,
  portalTitle,
  mobileRoleLabel,
  showAal2Badge = false,
  homeHref,
  navItems,
  navAriaLabel,
  children,
}: PortalShellProps) {
  const pathname = usePathname() ?? homeHref;
  const mobileBadge = mobileRoleLabel ?? portalTitle;

  const items: readonly NavigationItem[] = navItems.map((entry) => ({
    id: entry.id,
    label: entry.label,
    href: entry.href,
    icon: PORTAL_ICONS[entry.iconKey],
    isActive: isPortalRouteActive(pathname, entry.href, homeHref),
  }));

  const headerSlot = (
    <div className="flex w-full items-center justify-between gap-2">
      <Link
        href={homeHref}
        aria-label={`${brandConfig.name} ${portalTitle}`}
        className="text-text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-0 items-center gap-2 rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <BrandLogo variant="icon" size="sm" decorative className="sm:hidden" />
        <BrandLogo variant="full" size="sm" decorative className="hidden sm:inline-flex" />
        <span className="border-border-subtle bg-surface-muted text-text-secondary truncate rounded-[var(--badge-radius)] border px-2 py-0.5 text-xs font-semibold">
          <span className="sm:hidden">{mobileBadge}</span>
          <span className="hidden sm:inline">{portalTitle}</span>
        </span>
      </Link>

      <div className="flex shrink-0 items-center gap-1.5">
        {userId ? <NotificationBell userId={userId} keepAliveInBackground /> : null}
        {showAal2Badge ? (
          <span
            aria-label="AAL2 MFA Verified"
            title="AAL2 MFA Verified"
            className="border-success/30 bg-success-bg text-success inline-flex items-center gap-1 rounded-[var(--badge-radius)] border px-2 py-0.5 text-[11px] font-semibold"
          >
            <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="sr-only sm:not-sr-only">AAL2</span>
          </span>
        ) : null}

        <form action={signOutAction} className="shrink-0">
          <SubmitButton
            variant="ghost"
            size="md"
            aria-label="Sign out"
            className="size-[var(--control-hit-size)] px-0 sm:w-auto sm:px-3 lg:size-[var(--control-hit-size)] lg:px-0"
          >
            <LogOut aria-hidden="true" className="size-4" />
            <span className="sr-only sm:not-sr-only lg:sr-only">Sign out</span>
          </SubmitButton>
        </form>
      </div>
    </div>
  );

  return (
    <NavigationShell
      navItems={items}
      headerSlot={headerSlot}
      navAriaLabel={navAriaLabel}
      activeRouteKey={pathname}
    >
      <div className="mx-auto w-full max-w-7xl space-y-4 px-4 pt-3 pb-6 sm:space-y-6 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
        <OfflineGuardBanner />
        {children}
      </div>
    </NavigationShell>
  );
}
