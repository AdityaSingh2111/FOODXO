// src/features/navigation/portal-shell.tsx
// Shared responsive shell for role-gated Chef and Admin portals backed by NavigationShell.
"use client";

import {
  CalendarClock,
  ChefHat,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  MapPin,
  RotateCcw,
  Settings,
  ShoppingBag,
  Users,
  Utensils,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandFooter } from "@/components/brand/brand-footer";
import { BrandLogo } from "@/components/brand/brand-logo";
import { OfflineGuardBanner } from "@/components/patterns";
import { NavigationShell, SubmitButton } from "@/components/ui";
import { brandConfig } from "@/config/brand";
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
  | "refunds"
  | "config"
  | "chef";

export interface PortalNavDescriptor {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly iconKey: PortalIconKey;
}

export interface PortalShellProps {
  /** Portal banner title shown in mobile header and desktop sidebar. */
  readonly portalTitle: string;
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
  overview: <LayoutDashboard className="size-4" />,
  prep: <ClipboardList className="size-4" />,
  menu: <Utensils className="size-4" />,
  schedules: <CalendarClock className="size-4" />,
  orders: <ShoppingBag className="size-4" />,
  payments: <CreditCard className="size-4" />,
  partners: <Users className="size-4" />,
  demand: <MapPin className="size-4" />,
  refunds: <RotateCcw className="size-4" />,
  config: <Settings className="size-4" />,
  chef: <ChefHat className="size-4" />,
};

function isPortalRouteActive(pathname: string, href: string, homeHref: string): boolean {
  if (href === homeHref) {
    return pathname === homeHref;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Shared portal layout shell adapting cleanly between 360px mobile bottom navigation
 * and 1024px+ desktop sidebar, mounting `OfflineGuardBanner` and `signOutAction`.
 */
export function PortalShell({
  portalTitle,
  homeHref,
  navItems,
  navAriaLabel,
  children,
}: PortalShellProps) {
  const pathname = usePathname() ?? homeHref;

  const items: readonly NavigationItem[] = navItems.map((entry) => ({
    id: entry.id,
    label: entry.label,
    href: entry.href,
    icon: PORTAL_ICONS[entry.iconKey],
    isActive: isPortalRouteActive(pathname, entry.href, homeHref),
  }));

  const headerSlot = (
    <div className="flex items-center justify-between gap-2">
      <Link
        href={homeHref}
        aria-label={`${brandConfig.name} ${portalTitle}`}
        className="text-text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-0 items-center gap-2 rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <BrandLogo variant="full" size="sm" decorative />
        <span className="border-border-subtle bg-surface-muted text-text-secondary truncate rounded-[var(--badge-radius)] border px-2 py-0.5 text-xs font-semibold">
          {portalTitle}
        </span>
      </Link>

      <form action={signOutAction} className="shrink-0">
        <SubmitButton variant="ghost" size="md" aria-label="Sign out">
          <LogOut aria-hidden="true" className="size-4" />
          <span className="lg:hidden">Sign out</span>
        </SubmitButton>
      </form>
    </div>
  );

  return (
    <NavigationShell
      navItems={items}
      headerSlot={headerSlot}
      footerSlot={<BrandFooter />}
      navAriaLabel={navAriaLabel}
    >
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <OfflineGuardBanner />
        {children}
      </div>
    </NavigationShell>
  );
}
