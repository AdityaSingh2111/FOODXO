// src/app/partner/page.tsx
// Public /partner home-chef onboarding page highlighting recruitment benefits, FSSAI standards, FAQs, and schema.
import {
  CalendarCheck2,
  CheckCircle2,
  ChefHat,
  ChevronRight,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import Link from "next/link";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  PendingActionLink,
} from "@/components/ui";
import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { PARTNER_GUIDELINES } from "@/features/partner/types";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";
import { buildFaqPageJsonLd } from "@/lib/seo/structured-data-hubs";
import { PARTNER_FAQS } from "@/lib/seo/trust-faqs";

import type { Metadata } from "next";

export const revalidate = 86400;

export const metadata: Metadata = buildPageMetadata({
  title: "Home Chef Partner & Tiffin Registration",
  description: `Sell homemade food from home with FSSAI home chef onboarding and home tiffin business registration on ${brandConfig.name}. Zero surge fees and predictable prep.`,
  canonicalPath: routes.public.partner,
});

const BENEFITS = [
  {
    icon: CalendarCheck2,
    title: "Predictable daily tiffin counts",
    body: "Know exact Lunch and Dinner quantities early each morning from your Daily Batch Prep Sheet — zero guesswork or food waste.",
  },
  {
    icon: Wallet,
    title: "Zero surge commissions",
    body: "Complete home tiffin business registration with transparent payouts, upfront payments, and steady recurring income.",
  },
  {
    icon: ShieldCheck,
    title: "Verified neighbourhood trust",
    body: "Showcase your FSSAI home chef onboarding badge, 14-digit registration, and diner reviews within 2–10 km.",
  },
] as const;

/** Public `/partner` onboarding showcase page linking verified cooks into `/partner/apply`. */
export default async function PartnerLandingPage() {
  const baseUrl = getCanonicalSiteUrl();
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Partner as a Home Chef", url: `${baseUrl}${routes.public.partner}` },
  ]);
  const faqJsonLd = buildFaqPageJsonLd(PARTNER_FAQS);

  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      mobileHeader={{
        title: "Partner Chef",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: false,
      }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />

      <div className="space-y-5 sm:space-y-8">
        <nav
          aria-label="Breadcrumb"
          className="text-text-secondary flex flex-wrap items-center gap-1 text-xs sm:text-sm"
        >
          <Link
            href={routes.public.home}
            className="hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center px-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Home
          </Link>
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="text-text-primary px-1 font-semibold">Partner as a Home Chef</span>
        </nav>

        <section
          aria-labelledby="partner-hero-heading"
          className="border-border-subtle from-primary-subtle via-surface to-bg rounded-[var(--card-radius)] border bg-gradient-to-br p-4 sm:p-8"
        >
          <div className="max-w-3xl space-y-2 sm:space-y-4">
            <Badge variant="accent" className="hidden gap-1.5 sm:inline-flex">
              <ChefHat aria-hidden="true" className="size-3.5" />
              <span>{brandConfig.name} Home Chef Network</span>
            </Badge>

            <h1
              id="partner-hero-heading"
              className="font-display text-text-primary text-2xl leading-tight font-extrabold tracking-tight sm:text-4xl"
            >
              Sell homemade food from home to families nearby
            </h1>

            <p className="text-text-secondary text-sm leading-snug sm:text-lg sm:leading-relaxed">
              Complete your FSSAI home chef onboarding and home tiffin business registration on{" "}
              {brandConfig.name} to serve recurring Mon–Sat tiffins and scheduled single meals from
              your home kitchen.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-0.5 sm:gap-3 sm:pt-1">
              <Button asChild size="lg">
                <PendingActionLink href={routes.public.partnerApply}>
                  Apply as a Home Chef
                </PendingActionLink>
              </Button>
              <Button asChild variant="outline" size="lg">
                <PendingActionLink href={routes.chef.dashboard}>Open Chef Portal</PendingActionLink>
              </Button>
            </div>
          </div>
        </section>

        <section aria-labelledby="partner-benefits-heading" className="space-y-4">
          <h2
            id="partner-benefits-heading"
            className="font-display text-text-primary text-xl font-bold sm:text-2xl"
          >
            Why independent cooks choose {brandConfig.name}
          </h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {BENEFITS.map(({ icon: Icon, title, body }) => (
              <Card key={title}>
                <CardHeader className="space-y-2">
                  <div className="bg-primary-subtle text-primary inline-flex size-10 items-center justify-center rounded-[var(--radius-md)]">
                    <Icon aria-hidden="true" className="size-5" />
                  </div>
                  <CardTitle className="text-base">{title}</CardTitle>
                </CardHeader>
                <CardContent className="text-text-secondary pt-0 text-sm leading-relaxed">
                  {body}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="partner-guidelines-heading"
          className="border-border-subtle bg-surface space-y-5 rounded-[var(--card-radius)] border p-6 sm:p-8"
        >
          <div className="space-y-1">
            <h2
              id="partner-guidelines-heading"
              className="font-display text-text-primary text-xl font-bold sm:text-2xl"
            >
              Hygiene, FSSAI &amp; Packaging Guidelines
            </h2>
            <p className="text-text-secondary text-sm">
              Every partner kitchen confirms these five non-negotiable standards during onboarding.
            </p>
          </div>

          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {PARTNER_GUIDELINES.map((item) => (
              <li
                key={item.key}
                className="border-border-subtle bg-surface-muted flex items-start gap-3 rounded-[var(--radius-md)] border p-4"
              >
                <CheckCircle2 aria-hidden="true" className="text-success mt-0.5 size-5 shrink-0" />
                <div className="space-y-1">
                  <p className="text-text-primary text-sm font-semibold">{item.title}</p>
                  <p className="text-text-secondary text-xs leading-relaxed">{item.description}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="pt-1">
            <Button asChild size="lg">
              <PendingActionLink href={routes.public.partnerApply}>
                Start 4-Step Chef Application
              </PendingActionLink>
            </Button>
          </div>
        </section>

        <section
          aria-labelledby="partner-faqs-heading"
          className="border-border-subtle bg-surface space-y-3 rounded-[var(--card-radius)] border p-5 shadow-[var(--shadow-sm)] sm:p-6"
        >
          <h2
            id="partner-faqs-heading"
            className="font-display text-text-primary text-xl font-bold sm:text-2xl"
          >
            Chef Partner FAQs
          </h2>
          <div className="divide-border-subtle divide-y">
            {PARTNER_FAQS.map((faq) => (
              <div key={faq.question} className="space-y-1 py-3 first:pt-1 last:pb-1">
                <h3 className="font-display text-text-primary text-sm font-semibold sm:text-base">
                  {faq.question}
                </h3>
                <p className="text-text-secondary text-xs leading-relaxed sm:text-sm">
                  {faq.answerText}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AuthenticatedMarketplaceShell>
  );
}
