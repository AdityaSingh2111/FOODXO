// src/app/contact/page.tsx
// Cookie-free ISR Contact Us page surfacing direct channels, operating entity, and grievance officer details.
import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { ContactView } from "@/features/info/contact-view";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { buildPageMetadata } from "@/lib/seo/metadata";
import {
  buildBreadcrumbJsonLd,
  buildContactPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo/structured-data";

import type { Metadata } from "next";

export const revalidate = 86400;

export const metadata: Metadata = buildPageMetadata({
  title: "Contact Us",
  description: `Contact ${brandConfig.name} support, review operating details, reach our Grievance Officer, or inquire about home chef partnerships.`,
  canonicalPath: routes.public.contact,
});

/** Public `/contact` editorial page served via cookie-free ISR. */
export default async function ContactPage() {
  const baseUrl = getCanonicalSiteUrl();
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Contact Us", url: `${baseUrl}${routes.public.contact}` },
  ]);
  const contactJsonLd = buildContactPageJsonLd({
    siteUrl: baseUrl,
    path: routes.public.contact,
  });

  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      mobileHeader={{
        title: "Contact Us",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(contactJsonLd) }}
      />
      <ContactView />
    </AuthenticatedMarketplaceShell>
  );
}
