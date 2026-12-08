// src/features/navigation/mobile-account-trigger.tsx
// Compact 44x44 circular mobile header account trigger launching MobileAccountSheet.
"use client";

import { User } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { formatAccountInitials } from "@/features/navigation/account-identity";
import { cn } from "@/lib/utils/cn";

import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";

const MobileAccountSheet = dynamic(
  () => import("@/features/navigation/mobile-account-sheet").then((mod) => mod.MobileAccountSheet),
  { ssr: false, loading: () => null }
);

export interface MobileAccountTriggerProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly isAuthenticated: boolean;
  readonly userName?: string | null | undefined;
  readonly userEmail?: string | null | undefined;
  readonly roles?: readonly MarketplaceAccountRole[] | undefined;
  readonly collapsed?: boolean | undefined;
}

/**
 * Mobile (`< lg`) circular header avatar/guest trigger opening `MobileAccountSheet`.
 */
export function MobileAccountTrigger({
  open,
  onOpenChange,
  isAuthenticated,
  userName,
  userEmail,
  roles = [],
  collapsed = false,
}: MobileAccountTriggerProps) {
  const [hasOpened, setHasOpened] = useState(open);
  if (open && !hasOpened) {
    setHasOpened(true);
  }
  const initials = isAuthenticated ? formatAccountInitials(userName, userEmail) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setHasOpened(true);
          onOpenChange(true);
        }}
        tabIndex={collapsed ? -1 : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={isAuthenticated ? "Open mobile account menu" : "Sign in or open account"}
        data-testid="mobile-account-trigger"
        className={cn(
          "focus-visible:outline-focus-ring inline-flex size-[var(--control-hit-size)] shrink-0 items-center justify-center rounded-full border text-xs font-bold tracking-wide transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.96] motion-reduce:transform-none lg:hidden",
          isAuthenticated
            ? "from-primary to-primary-hover text-primary-fg border-primary/20 ring-primary/20 bg-gradient-to-br shadow-sm ring-2"
            : "border-border bg-surface text-text-primary hover:bg-surface-muted/80 shadow-xs"
        )}
      >
        {initials ? <span>{initials}</span> : <User aria-hidden="true" className="size-4" />}
      </button>

      {open || hasOpened ? (
        <MobileAccountSheet
          open={open}
          onOpenChange={onOpenChange}
          isAuthenticated={isAuthenticated}
          userName={userName}
          userEmail={userEmail}
          roles={roles}
        />
      ) : null}
    </>
  );
}
