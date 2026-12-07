// src/components/brand/brand-footer.tsx
// Structured 2-column mobile brand footer with plain-English links and consumer sign-off band.
import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import { PendingActionLink } from "@/components/ui/pending-action-link";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { InstallAppTrigger } from "@/features/pwa/install-app-trigger";
import { cn } from "@/lib/utils/cn";

export interface BrandFooterProps {
  /** Compact variant tailored for narrow sidebar rail footers. */
  readonly compact?: boolean | undefined;
  /** Reserves clearance above the fixed mobile bottom nav bar on top-level consumer routes. */
  readonly hasBottomNav?: boolean | undefined;
  /** Optional class override on the `<footer>` container. */
  readonly className?: string | undefined;
}

const FOOTER_LINK_CLASS =
  "text-text-primary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2";

const ORDER_LINKS = [
  { label: "Home Kitchens", href: routes.public.kitchens },
  { label: "Daily Tiffins", href: routes.customer.subscriptions },
  { label: "Track Orders", href: routes.customer.orders },
] as const;

const HELP_LEGAL_LINKS = [
  { label: "Help & Support", href: routes.public.support },
  { label: `Cook with ${brandConfig.name}`, href: routes.public.partner },
  { label: "Chef Login", href: routes.chef.dashboard },
  { label: "Terms", href: routes.public.terms },
  { label: "Privacy Policy", href: routes.public.privacyPolicy },
  { label: "Refund Policy", href: routes.public.refundPolicy },
  { label: "Food Safety", href: routes.public.foodSafety },
] as const;

/**
 * Renders `brandConfig` description, 2-column consumer links, and low-contrast sign-off band linked to home.
 */
export function BrandFooter({ compact = false, hasBottomNav = true, className }: BrandFooterProps) {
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
        <PendingActionLink
          href={routes.public.home}
          className="text-text-link hover:text-primary-hover focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center gap-1.5 font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Back to marketplace
        </PendingActionLink>
      </footer>
    );
  }

  return (
    <footer
      className={cn(
        "border-border-subtle bg-surface text-text-secondary mt-auto w-full border-t",
        hasBottomNav ? "pb-24 lg:pb-0" : "pb-6 lg:pb-0",
        className
      )}
    >
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between lg:gap-12">
          <p className="text-text-secondary max-w-sm text-sm leading-relaxed">
            {brandConfig.description}
          </p>

          <nav
            aria-label="Footer navigation"
            className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:flex lg:gap-12"
          >
            <div>
              <p
                id="footer-order-heading"
                className="font-display text-text-primary text-xs font-semibold tracking-wider uppercase"
              >
                Order
              </p>
              <ul aria-labelledby="footer-order-heading" className="mt-1.5 flex flex-col text-sm">
                {ORDER_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className={FOOTER_LINK_CLASS}>
                      {item.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <InstallAppTrigger />
                </li>
              </ul>
            </div>

            <div className="sm:col-span-2 lg:col-span-1">
              <p
                id="footer-help-heading"
                className="font-display text-text-primary text-xs font-semibold tracking-wider uppercase"
              >
                Help &amp; Legal
              </p>
              <ul
                aria-labelledby="footer-help-heading"
                className="mt-1.5 flex flex-col text-sm sm:grid sm:grid-cols-2 sm:gap-x-8"
              >
                {HELP_LEGAL_LINKS.map((item) => (
                  <li key={item.href}>
                    {item.href === routes.public.partner ? (
                      <PendingActionLink
                        href={item.href}
                        className={cn(FOOTER_LINK_CLASS, "gap-1.5")}
                      >
                        {item.label}
                      </PendingActionLink>
                    ) : (
                      <Link
                        href={item.href}
                        {...(item.href === routes.chef.dashboard ? { prefetch: false } : {})}
                        className={FOOTER_LINK_CLASS}
                      >
                        {item.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </div>

        <div className="border-border-subtle mt-8 flex flex-col gap-3 border-t pt-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col items-start">
            <Link
              href={routes.public.home}
              aria-label={`${brandConfig.name} home`}
              className="font-display text-text-tertiary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center rounded-[var(--radius-md)] text-2xl font-extrabold tracking-tight transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-3xl"
            >
              {brandConfig.name}
            </Link>
            <p className="text-text-tertiary text-sm">{brandConfig.supportingMessage}</p>
          </div>

          <div className="text-text-tertiary flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span>{brandConfig.communications.supportLabel}</span>
            {supportEmail ? (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href={`mailto:${supportEmail}`}
                  className="text-text-link focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {supportEmail}
                </a>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </footer>
  );
}
