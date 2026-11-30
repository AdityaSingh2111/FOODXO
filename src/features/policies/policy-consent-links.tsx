// src/features/policies/policy-consent-links.tsx
// Compact accessible inline Terms & Refund Policy consent note reused across checkout and subscription modals.
import Link from "next/link";

import { routes } from "@/config/routes";

export interface PolicyConsentLinksProps {
  readonly prefixText: string;
}

/** Displays compact `44px+` inline links to `/terms` and `/refund-policy`. */
export function PolicyConsentLinks({ prefixText }: PolicyConsentLinksProps) {
  return (
    <p className="text-text-secondary flex flex-wrap items-center gap-x-1.5 text-xs">
      <span>{prefixText}</span>
      <Link
        href={routes.public.terms}
        className="text-text-link inline-flex min-h-[var(--control-hit-size)] items-center underline"
      >
        Terms
      </Link>
      <span>&amp;</span>
      <Link
        href={routes.public.refundPolicy}
        className="text-text-link inline-flex min-h-[var(--control-hit-size)] items-center underline"
      >
        Refund Policy
      </Link>
      .
    </p>
  );
}
