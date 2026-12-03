// src/features/navigation/header-account-menu.tsx
// Role-aware account disclosure menu linking customers to /orders, /addresses, and Chef/Admin portals.
"use client";

import {
  Bell,
  CalendarDays,
  ChefHat,
  ChevronDown,
  LifeBuoy,
  LogIn,
  LogOut,
  MapPin,
  Receipt,
  ShieldCheck,
  User,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { Badge, Button, SubmitButton } from "@/components/ui";
import { routes } from "@/config/routes";
import {
  formatAccountInitials,
  resolveAccountFirstName,
} from "@/features/navigation/account-identity";
import { useDisclosurePresence } from "@/lib/ui/use-disclosure-presence";
import { cn } from "@/lib/utils/cn";
import { signOutAction } from "@/server/actions/auth.actions";

export type MarketplaceAccountRole = "customer" | "chef" | "admin" | "delivery_operator";

export interface HeaderAccountMenuProps {
  /** Whether the visitor holds an active authenticated session. */
  readonly isAuthenticated: boolean;
  /** Optional signed-in full name surfaced prominently in the menu header. */
  readonly userName?: string | null | undefined;
  /** Optional signed-in email surfaced as secondary identity or fallback in the menu header. */
  readonly userEmail?: string | null | undefined;
  /** Active database-verified roles controlling Chef/Admin one-click portal switchers. */
  readonly roles?: readonly MarketplaceAccountRole[] | undefined;
}

/**
 * Accessible account disclosure menu providing `/orders`, `/addresses`, role-gated
 * Chef/Admin portal switchers, and Sign In / Sign Out controls with 44px touch targets.
 */
export function HeaderAccountMenu({
  isAuthenticated,
  userName,
  userEmail,
  roles = [],
}: HeaderAccountMenuProps) {
  const [open, setOpen] = useState(false);
  const menuPanelId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const menuPresence = useDisclosurePresence(open, 160);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [open]);

  if (!isAuthenticated) {
    return (
      <Button asChild variant="outline" size="md" className="shrink-0">
        <Link href={routes.auth.login}>
          <LogIn aria-hidden="true" className="size-4" />
          <span>Sign in</span>
        </Link>
      </Button>
    );
  }

  const isChef = roles.includes("chef");
  const isAdmin = roles.includes("admin");
  const trimmedName = userName?.trim() || null;
  const trimmedEmail = userEmail?.trim() || null;
  const primaryIdentity = trimmedName ?? trimmedEmail;
  const initials = formatAccountInitials(trimmedName, trimmedEmail);
  const firstName = resolveAccountFirstName(trimmedName, trimmedEmail);

  return (
    <div ref={containerRef} className="relative">
      <Button
        type="button"
        variant="outline"
        size="md"
        aria-expanded={open}
        aria-controls={menuPanelId}
        aria-label="Open account menu"
        onClick={() => setOpen((prev) => !prev)}
        className="gap-2 rounded-[var(--badge-radius)] pr-2.5 pl-1.5"
      >
        <span
          aria-hidden="true"
          className="bg-primary-subtle text-primary inline-flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold"
        >
          {initials ?? <User className="size-3.5" />}
        </span>
        <span className="max-w-24 truncate text-sm font-semibold">{firstName}</span>
        {isAdmin || isChef ? (
          <Badge variant="accent" className="hidden px-1.5 py-0 text-[10px] xl:inline-flex">
            {isAdmin ? "Admin" : "Chef"}
          </Badge>
        ) : null}
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "text-text-secondary size-3.5 transition-transform duration-[var(--duration-fast)]",
            open && "rotate-180"
          )}
        />
      </Button>

      {menuPresence.shouldRender ? (
        <div
          id={menuPanelId}
          role="region"
          aria-label="Account navigation menu"
          data-state={menuPresence.stateAttr}
          aria-hidden={!open || undefined}
          inert={!open ? true : undefined}
          onAnimationEnd={menuPresence.onAnimationEnd}
          className="dropdown-enter dropdown-motion border-border bg-surface-overlay absolute right-0 z-[var(--z-dropdown)] mt-2 w-64 rounded-[var(--card-radius)] border p-2 shadow-lg"
        >
          {primaryIdentity ? (
            <div className="border-border-subtle mb-1.5 border-b px-3 py-2">
              <p className="text-text-tertiary text-xs">Signed in as</p>
              <p className="text-text-primary truncate text-sm font-semibold">{primaryIdentity}</p>
              {trimmedName && trimmedEmail ? (
                <p className="text-text-secondary truncate text-xs">{trimmedEmail}</p>
              ) : null}
            </div>
          ) : null}

          <nav aria-label="Account links" className="flex flex-col gap-1">
            <Link
              href={routes.customer.orders}
              onClick={() => setOpen(false)}
              className="text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring flex min-h-[var(--btn-height-md)] items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <Receipt aria-hidden="true" className="text-text-secondary size-4" />
              <span>Your orders</span>
            </Link>

            <Link
              href={routes.customer.subscriptions}
              onClick={() => setOpen(false)}
              className="text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring flex min-h-[var(--btn-height-md)] items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <CalendarDays aria-hidden="true" className="text-text-secondary size-4" />
              <span>My Tiffins</span>
            </Link>

            <Link
              href={routes.customer.addresses}
              onClick={() => setOpen(false)}
              className="text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring flex min-h-[var(--btn-height-md)] items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <MapPin aria-hidden="true" className="text-text-secondary size-4" />
              <span>Saved addresses</span>
            </Link>

            <Link
              href={routes.customer.notifications}
              onClick={() => setOpen(false)}
              className="text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring flex min-h-[var(--btn-height-md)] items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <Bell aria-hidden="true" className="text-text-secondary size-4" />
              <span>Notifications</span>
            </Link>

            <Link
              href={routes.public.support}
              onClick={() => setOpen(false)}
              className="text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring flex min-h-[var(--btn-height-md)] items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <LifeBuoy aria-hidden="true" className="text-text-secondary size-4" />
              <span>Help &amp; Support</span>
            </Link>

            {isChef ? (
              <Link
                href={routes.chef.dashboard}
                onClick={() => setOpen(false)}
                className="text-primary bg-primary-subtle/60 hover:bg-primary-subtle focus-visible:outline-focus-ring flex min-h-[var(--btn-height-md)] items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <ChefHat aria-hidden="true" className="size-4" />
                <span>Chef Portal</span>
              </Link>
            ) : null}

            {isAdmin ? (
              <Link
                href={routes.admin.dashboard}
                onClick={() => setOpen(false)}
                className="text-primary bg-primary-subtle/60 hover:bg-primary-subtle focus-visible:outline-focus-ring flex min-h-[var(--btn-height-md)] items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <ShieldCheck aria-hidden="true" className="size-4" />
                <span>Admin Portal</span>
              </Link>
            ) : null}
          </nav>

          <div className="border-border-subtle mt-1.5 border-t pt-1.5">
            <form action={signOutAction}>
              <SubmitButton
                variant="ghost"
                size="md"
                pendingLabel="Signing out…"
                className="text-text-secondary hover:text-error w-full justify-start"
              >
                <LogOut aria-hidden="true" className="size-4" />
                <span>Sign out</span>
              </SubmitButton>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
