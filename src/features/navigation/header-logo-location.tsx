// src/features/navigation/header-logo-location.tsx
// Top-row header brand wordmark and interactive delivery location picker trigger.
"use client";

import { ChevronDown, MapPin } from "lucide-react";
import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import { LinkPendingSpinner } from "@/components/ui/link-pending-indicator";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";

export interface HeaderLogoAndLocationProps {
  readonly locationPillLabel: string;
  readonly pickerOpen: boolean;
  readonly collapsed: boolean;
  readonly onOpenPicker: () => void;
}

/** Renders the desktop brand link and shared delivery-area modal trigger button. */
export function HeaderLogoAndLocation({
  locationPillLabel,
  pickerOpen,
  collapsed,
  onOpenPicker,
}: HeaderLogoAndLocationProps) {
  return (
    <>
      <Link
        href={routes.public.home}
        aria-label={brandConfig.name}
        tabIndex={collapsed ? -1 : undefined}
        className="text-text-primary focus-visible:outline-focus-ring hidden min-h-[var(--control-hit-size)] shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] pr-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 lg:order-1 lg:inline-flex"
      >
        <BrandLogo variant="full" size="sm" decorative />
        <LinkPendingSpinner />
      </Link>

      <button
        type="button"
        onClick={onOpenPicker}
        tabIndex={collapsed ? -1 : undefined}
        aria-haspopup="dialog"
        aria-expanded={pickerOpen}
        aria-label={`Select delivery location (${locationPillLabel})`}
        data-testid="header-location-pill"
        className="text-text-primary hover:bg-surface-muted/75 focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-0 flex-1 items-center justify-start gap-1.5 rounded-[var(--radius-lg)] px-1.5 text-sm font-semibold transition-[background-color,transform] duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none motion-reduce:active:scale-100 sm:px-2 lg:order-2 lg:w-auto lg:max-w-36 lg:flex-none xl:max-w-44"
      >
        <MapPin aria-hidden="true" className="text-primary size-4 shrink-0" />
        <span className="truncate">{locationPillLabel}</span>
        <ChevronDown aria-hidden="true" className="text-text-tertiary size-4 shrink-0" />
      </button>
    </>
  );
}
