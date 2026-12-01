// src/components/brand/brand-footer.tsx
// Compact, responsive brand footer rendered across marketplace and portal shells via brandConfig.
import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { InstallAppTrigger } from "@/features/pwa/install-app-trigger";
import { cn } from "@/lib/utils/cn";

export interface BrandFooterProps {
  /** Compact variant tailored for narrow sidebar rail footers. */
  readonly compact?: boolean | undefined;
  /** Optional class override on the `<footer>` container. */
  readonly className?: string | undefined;
}

/**
 * Renders consistent `brandConfig` identity, tagline, supporting message, and discovery links.
 */
export function BrandFooter({ compact = false, className }: BrandFooterProps) {
  const supportEmail = brandConfig.communications.supportEmail;

  if (compact) {
    return (
      <footer
        className={cn(
          "border-border-subtle bg-surface text-text-secondary space-y-2 border-t px-4 py-3 text-xs",
          className
        )}
      >
        <BrandLogo variant="wordmark" size="sm" showTagline />
        <p className="text-text-tertiary leading-snug">{brandConfig.supportingMessage}</p>
        <Link
          href={routes.public.home}
          className="text-text-link hover:text-primary-hover focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Back to marketplace
        </Link>
      </footer>
    );
  }

  return (
    <footer
      className={cn(
        "border-border-subtle bg-surface text-text-secondary mt-auto w-full border-t pb-24 lg:pb-0",
        className
      )}
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-8 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="max-w-md space-y-2">
          <Link
            href={routes.public.home}
            aria-label={`${brandConfig.name} home`}
            className="focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <BrandLogo variant="full" size="sm" showTagline decorative />
          </Link>
          <p className="text-text-secondary text-sm leading-relaxed">
            {brandConfig.supportingMessage} {brandConfig.description}
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:items-end">
          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-4 text-sm">
            <Link
              href={routes.public.kitchens}
              className="text-text-primary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Browse kitchens
            </Link>
            <Link
              href={routes.customer.orders}
              className="text-text-primary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Track orders
            </Link>
            <Link
              href={routes.public.partner}
              className="text-text-primary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Partner as a Home Chef
            </Link>
            <Link
              href={routes.chef.dashboard}
              className="text-text-primary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Home chef portal
            </Link>
            <Link
              href={routes.public.terms}
              className="text-text-primary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Terms
            </Link>
            <Link
              href={routes.public.refundPolicy}
              className="text-text-primary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Refund Policy
            </Link>
            <Link
              href={routes.public.foodSafety}
              className="text-text-primary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Food Safety
            </Link>
            <Link
              href={routes.public.support}
              className="text-text-primary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Help &amp; Support
            </Link>
            <InstallAppTrigger />
          </nav>

          <p className="text-text-tertiary text-xs">
            {brandConfig.communications.supportLabel}
            {supportEmail ? (
              <>
                {" · "}
                <a href={`mailto:${supportEmail}`} className="text-text-link hover:underline">
                  {supportEmail}
                </a>
              </>
            ) : null}
          </p>
        </div>
      </div>
    </footer>
  );
}
