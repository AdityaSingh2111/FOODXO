// src/components/brand/brand-footer.tsx
// Structured 2-column mobile brand footer with plain-English links and consumer sign-off band.
import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import { BrandSocialLinks } from "@/components/brand/brand-social-links";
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
  { label: "Daily Tiffins", href: routes.public.tiffins },
  { label: "Service Areas", href: routes.public.localities },
] as const;

const COMPANY_LINKS = [
  { label: "About Us", href: routes.public.about },
  { label: `Cook with ${brandConfig.name}`, href: routes.public.partner },
  { label: "Food Safety", href: routes.public.foodSafety },
  { label: "Contact Us", href: routes.public.contact },
] as const;

const HELP_LEGAL_LINKS = [
  { label: "Help & Support", href: routes.public.support },
  { label: "Terms", href: routes.public.terms },
  { label: "Privacy Policy", href: routes.public.privacyPolicy },
  { label: "Refund Policy", href: routes.public.refundPolicy },
  { label: "Delivery Policy", href: routes.public.shippingPolicy },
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
          <div className="flex max-w-sm flex-col gap-3">
            <Link
              href={routes.public.home}
              aria-label={`${brandConfig.name} home`}
              className="focus-visible:outline-focus-ring inline-flex w-fit flex-col rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <BrandLogo variant="full" size="md" showTagline decorative />
            </Link>
            <p className="text-text-secondary text-sm leading-relaxed">{brandConfig.description}</p>
            <BrandSocialLinks className="pt-1" />
          </div>

          <nav
            aria-label="Footer navigation"
            className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:flex lg:gap-12"
          >
            <div>
              <p
                id="footer-order-heading"
                className="font-display text-text-tertiary text-xs font-bold tracking-widest uppercase"
              >
                Order
              </p>
              <ul aria-labelledby="footer-order-heading" className="mt-2.5 flex flex-col text-sm">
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

            <div>
              <p
                id="footer-company-heading"
                className="font-display text-text-tertiary text-xs font-bold tracking-widest uppercase"
              >
                Company
              </p>
              <ul aria-labelledby="footer-company-heading" className="mt-2.5 flex flex-col text-sm">
                {COMPANY_LINKS.map((item) => (
                  <li key={item.href}>
                    {item.href === routes.public.partner ? (
                      <PendingActionLink
                        href={item.href}
                        className={cn(FOOTER_LINK_CLASS, "gap-1.5")}
                      >
                        {item.label}
                      </PendingActionLink>
                    ) : (
                      <Link href={item.href} className={FOOTER_LINK_CLASS}>
                        {item.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <p
                id="footer-help-heading"
                className="font-display text-text-tertiary text-xs font-bold tracking-widest uppercase"
              >
                Help &amp; Legal
              </p>
              <ul
                aria-labelledby="footer-help-heading"
                className="mt-2.5 grid grid-cols-2 gap-x-4 text-sm sm:flex sm:flex-col"
              >
                {HELP_LEGAL_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className={FOOTER_LINK_CLASS}>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </div>

        <div className="border-border-subtle mt-8 flex flex-col gap-2 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-text-tertiary flex flex-wrap items-center gap-x-1.5 text-xs">
            <span>© {new Date().getFullYear()}</span>
            <span>{brandConfig.name}</span>
            <span aria-hidden="true">·</span>
            <span>{brandConfig.supportingMessage}</span>
          </p>

          <div className="text-text-tertiary flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <Link
              href={routes.public.support}
              className="text-text-secondary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {brandConfig.communications.supportLabel}
            </Link>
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
