// src/features/policies/policy-consent-links.tsx
// Compact accessible inline Terms & Refund Policy consent note reused across checkout and subscription modals.
import Link from "next/link";

import { routes } from "@/config/routes";

export interface PolicyConsentLinksProps {
  readonly prefixText: string;
}

const INLINE_CONSENT_LINK_CLASS =
  "text-primary hover:text-primary-hover focus-visible:outline-focus-ring font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2";

/** Displays compact inline prose links to `/terms` and `/refund-policy` without breaking sentence line height. */
export function PolicyConsentLinks({ prefixText }: PolicyConsentLinksProps) {
  return (
    <p className="text-text-secondary text-xs leading-relaxed">
      {prefixText}{" "}
      <Link href={routes.public.terms} className={INLINE_CONSENT_LINK_CLASS}>
        Terms
      </Link>{" "}
      &amp;{" "}
      <Link href={routes.public.refundPolicy} className={INLINE_CONSENT_LINK_CLASS}>
        Refund Policy
      </Link>
      .
    </p>
  );
}
