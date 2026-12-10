// src/features/info/about-view.tsx
// Editorial About Us view presenting centralized brand mission, vision, kitchen standards, and governance links.
import {
  CalendarCheck2,
  ChefHat,
  ChevronRight,
  Compass,
  HeartHandshake,
  ShieldCheck,
  Sparkles,
  Target,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { GOVERNANCE_POLICY_CONSTANTS } from "@/config/policies";
import { routes } from "@/config/routes";

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    icon: UtensilsCrossed,
    title: "Browse verified kitchens nearby",
    description:
      "Discover neighbourhood home chefs within local delivery radii and filter the entire marketplace to 100% Pure Veg kitchens with one tap.",
  },
  {
    step: "02",
    icon: CalendarCheck2,
    title: "Order a meal or subscribe to daily tiffins",
    description:
      "Pick single meals or flexible Breakfast, Lunch, and Dinner tiffin plans with transparent IST cut-offs, skips, and rollover credits.",
  },
  {
    step: "03",
    icon: Sparkles,
    title: "Cooked fresh after every slot cut-off",
    description:
      "Home chefs prepare small batches fresh to exact order counts—packed in food-grade, tamper-evident containers and delivered locally.",
  },
] as const;

const TRUST_PILLARS = [
  {
    title: `Mandatory ${GOVERNANCE_POLICY_CONSTANTS.fssaiDigitCount}-digit FSSAI verification`,
    description:
      "Every partner kitchen submits a valid FSSAI registration or licence, government ID, and kitchen photographs reviewed manually before going live.",
  },
  {
    title: "Strict Pure Veg vs. Mixed separation",
    description:
      "100% Pure Veg kitchens maintain dedicated vegetarian cookware and prep counters. Mixed kitchens stay completely hidden whenever Pure Veg Mode is active.",
  },
  {
    title: "Empowering independent home chefs",
    description:
      "Chefs get predictable early-morning batch prep sheets, transparent payouts, and zero surge-pricing guesswork while cooking from their own kitchens.",
  },
] as const;

/** Public `/about` editorial view consuming `brandConfig` and centralized policy constants. */
export function AboutView() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 sm:space-y-8">
      <nav
        aria-label="Breadcrumb"
        className="text-text-secondary flex flex-wrap items-center gap-1 text-sm"
      >
        <Link
          href={routes.public.home}
          className="hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center px-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Home
        </Link>
        <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="text-text-primary px-1 font-semibold">About Us</span>
      </nav>

      <header
        aria-labelledby="about-hero-heading"
        className="border-border-subtle from-primary-subtle via-surface to-bg space-y-3 rounded-[var(--card-radius)] border bg-gradient-to-br p-5 sm:space-y-4 sm:p-8"
      >
        <Badge variant="accent" className="gap-1.5">
          <HeartHandshake aria-hidden="true" className="size-3.5" />
          <span>
            {brandConfig.name} · {brandConfig.tagline}
          </span>
        </Badge>

        <h1
          id="about-hero-heading"
          className="font-display text-text-primary text-2xl leading-tight font-extrabold tracking-tight sm:text-4xl"
        >
          Real homemade food from verified neighbourhood kitchens
        </h1>

        <p className="text-text-secondary max-w-3xl text-sm leading-relaxed sm:text-lg">
          {brandConfig.positioning} {brandConfig.supportingMessage}
        </p>

        <div className="flex flex-wrap gap-3 pt-1">
          <Button asChild variant="primary" size="md">
            <Link href={routes.public.kitchens}>Browse Home Kitchens</Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={routes.public.tiffins}>Explore Daily Tiffins</Link>
          </Button>
        </div>
      </header>

      <section aria-labelledby="mission-vision-heading" className="space-y-3">
        <h2 id="mission-vision-heading" className="sr-only">
          Our Mission and Vision
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="bg-surface">
            <CardHeader className="space-y-2 p-5 sm:p-6">
              <div className="bg-primary-subtle text-primary inline-flex size-10 items-center justify-center rounded-[var(--radius-md)]">
                <Target aria-hidden="true" className="size-5" />
              </div>
              <CardTitle className="text-lg">Our Mission</CardTitle>
            </CardHeader>
            <CardContent className="px-5 pt-0 pb-5 sm:px-6 sm:pb-6">
              <p className="text-text-secondary text-sm leading-relaxed sm:text-base">
                {brandConfig.mission}
              </p>
            </CardContent>
          </Card>

          <Card className="bg-surface">
            <CardHeader className="space-y-2 p-5 sm:p-6">
              <div className="bg-primary-subtle text-primary inline-flex size-10 items-center justify-center rounded-[var(--radius-md)]">
                <Compass aria-hidden="true" className="size-5" />
              </div>
              <CardTitle className="text-lg">Our Vision</CardTitle>
            </CardHeader>
            <CardContent className="px-5 pt-0 pb-5 sm:px-6 sm:pb-6">
              <p className="text-text-secondary text-sm leading-relaxed sm:text-base">
                {brandConfig.vision}
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      <section aria-labelledby="how-it-works-heading" className="space-y-3 sm:space-y-4">
        <div className="space-y-1">
          <h2
            id="how-it-works-heading"
            className="font-display text-text-primary text-lg font-bold tracking-tight sm:text-2xl"
          >
            How {brandConfig.name} Works
          </h2>
          <p className="text-text-secondary text-sm">
            Designed around fresh daily meal batches rather than on-demand warehouse prep.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {HOW_IT_WORKS_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.step} className="bg-surface">
                <CardHeader className="space-y-2 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="bg-primary-subtle text-primary inline-flex size-10 items-center justify-center rounded-[var(--radius-md)]">
                      <Icon aria-hidden="true" className="size-5" />
                    </div>
                    <span className="font-display text-text-tertiary text-sm font-bold">
                      {item.step}
                    </span>
                  </div>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                  <CardDescription className="text-sm leading-relaxed">
                    {item.description}
                  </CardDescription>
                </CardHeader>
              </Card>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="trust-standards-heading" className="space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="trust-standards-heading"
            className="font-display text-text-primary text-lg font-bold tracking-tight sm:text-2xl"
          >
            Kitchen Verification &amp; Chef Standards
          </h2>
          <Link
            href={routes.public.foodSafety}
            className="text-text-link hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Read Food Safety Standards →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {TRUST_PILLARS.map((pillar) => (
            <Card key={pillar.title} className="bg-surface">
              <CardHeader className="p-5 pb-2">
                <CardTitle className="text-base">{pillar.title}</CardTitle>
              </CardHeader>
              <CardContent className="px-5 pt-0 pb-5">
                <p className="text-text-secondary text-sm leading-relaxed">{pillar.description}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="chef-network-heading"
        className="border-border-subtle bg-surface rounded-[var(--card-radius)] border p-5 shadow-[var(--shadow-sm)] sm:p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="text-primary inline-flex items-center gap-1.5 text-sm font-semibold">
              <ChefHat aria-hidden="true" className="size-4" />
              <span>Home Chef Partner Network</span>
            </div>
            <h2
              id="chef-network-heading"
              className="font-display text-text-primary text-lg font-bold tracking-tight sm:text-xl"
            >
              Cook from home with predictable daily orders
            </h2>
            <p className="text-text-secondary max-w-2xl text-sm leading-relaxed">
              Join verified home chefs serving neighbours with transparent payouts, morning prep
              counts, and zero surge-fee guesswork.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5">
            <Button asChild variant="primary" size="md">
              <Link href={routes.public.partner}>Partner as a Home Chef</Link>
            </Button>
          </div>
        </div>
      </section>

      <aside
        aria-label="Platform governance and contact links"
        className="border-border-subtle bg-surface-muted space-y-3 rounded-[var(--card-radius)] border p-5"
      >
        <div className="text-text-primary flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck aria-hidden="true" className="text-primary size-4 shrink-0" />
          <span>Operating Identity &amp; Policies</span>
        </div>
        <p className="text-text-secondary text-sm leading-relaxed">
          {brandConfig.contact.legalEntityName ? (
            <>
              Operated by <strong>{brandConfig.contact.legalEntityName}</strong> in{" "}
              {brandConfig.contact.grievanceLocation}.{" "}
            </>
          ) : (
            <>Operating in {brandConfig.contact.grievanceLocation}. </>
          )}
          Review our transparent marketplace policies or reach our support team anytime.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="md">
            <Link href={routes.public.contact}>Contact Us</Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={routes.public.support}>Help &amp; Support</Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={routes.public.terms}>Terms</Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={routes.public.shippingPolicy}>Delivery Policy</Link>
          </Button>
        </div>
      </aside>
    </div>
  );
}
