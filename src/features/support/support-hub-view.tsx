// src/features/support/support-hub-view.tsx
// Centralized /support Contact & FAQ Hub with quick-help routing cards, channel links, and live policy FAQs.
"use client";

import {
  CalendarDays,
  ChefHat,
  Clock,
  LifeBuoy,
  Mail,
  MessageCircle,
  Phone,
  Receipt,
} from "lucide-react";
import Link from "next/link";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { SupportFaqAccordion } from "@/features/support/support-faq-accordion";

const QUICK_HELP_CARDS = [
  {
    id: "orders-upi",
    icon: Receipt,
    title: "Orders & UPI Verification",
    description:
      "Track kitchen prep status, submit or correct your 12-digit UTR reference, or check refund eligibility.",
    links: [
      { label: "View your orders", href: routes.customer.orders, variant: "primary" as const },
      { label: "Refund policy", href: routes.public.refundPolicy, variant: "outline" as const },
    ],
  },
  {
    id: "tiffin-skips",
    icon: CalendarDays,
    title: "Tiffin Skips, Rollovers & Cancellations",
    description:
      "Pause or skip upcoming breakfast, lunch, or dinner tiffins before IST cut-offs and review rollover rules.",
    links: [
      {
        label: "Manage My Tiffins",
        href: routes.customer.subscriptions,
        variant: "primary" as const,
      },
      { label: "Refund policy", href: routes.public.refundPolicy, variant: "outline" as const },
    ],
  },
  {
    id: "chef-partner",
    icon: ChefHat,
    title: "Home Chef Partner Help",
    description:
      "Apply with your 14-digit FSSAI registration, review hygiene standards, or check daily batch expectations.",
    links: [
      { label: "Partner with us", href: routes.public.partner, variant: "primary" as const },
      { label: "Food safety", href: routes.public.foodSafety, variant: "outline" as const },
    ],
  },
] as const;

/**
 * Renders the `/support` Contact & FAQ Hub backed by `brandConfig.communications` and `policies.ts`.
 */
export function SupportHubView() {
  const { supportEmail, supportPhone, whatsappUrl, supportHours, supportLabel } =
    brandConfig.communications;
  const telHref = supportPhone ? `tel:${supportPhone.replace(/[^\d+]/g, "")}` : null;
  const hasUnconfiguredOptionalChannels = !supportPhone || !whatsappUrl;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8">
      <header
        aria-labelledby="support-hub-heading"
        className="border-border-subtle from-primary-subtle via-surface to-bg space-y-4 rounded-[var(--card-radius)] border bg-gradient-to-br p-6 sm:p-8"
      >
        <Badge variant="accent" className="gap-1.5">
          <LifeBuoy aria-hidden="true" className="size-3.5" />
          <span>{supportLabel}</span>
        </Badge>

        <div className="space-y-2">
          <h1
            id="support-hub-heading"
            className="font-display text-text-primary text-2xl font-extrabold tracking-tight sm:text-3xl"
          >
            Help &amp; Support Hub
          </h1>
          <p className="text-text-secondary max-w-2xl text-sm leading-relaxed sm:text-base">
            Find fast answers for {brandConfig.name} orders, manual UPI verification, tiffin
            rollovers, and home chef onboarding, or reach our support team directly.
          </p>
        </div>
      </header>

      <section aria-labelledby="quick-help-heading" className="space-y-4">
        <h2
          id="quick-help-heading"
          className="font-display text-text-primary text-xl font-bold tracking-tight"
        >
          Quick-Help Routing
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {QUICK_HELP_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Card key={card.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-2">
                  <div className="bg-primary-subtle text-primary inline-flex size-10 items-center justify-center rounded-[var(--radius-md)]">
                    <Icon aria-hidden="true" className="size-5" />
                  </div>
                  <CardTitle className="text-base">{card.title}</CardTitle>
                  <CardDescription className="leading-relaxed">{card.description}</CardDescription>
                </CardHeader>

                <CardFooter className="flex-wrap gap-2 pt-2">
                  {card.links.map((link) => (
                    <Button key={link.href + link.label} asChild variant={link.variant} size="md">
                      <Link href={link.href}>{link.label}</Link>
                    </Button>
                  ))}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="direct-contact-heading">
        <Card className="bg-surface">
          <CardHeader className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="direct-contact-heading"
                className="font-display text-text-primary text-xl font-bold tracking-tight"
              >
                Direct Support Channels
              </h2>
              <Badge variant="neutral" className="gap-1.5">
                <Clock aria-hidden="true" className="size-3.5" />
                <span>{supportHours}</span>
              </Badge>
            </div>
            <CardDescription>
              Reach {supportLabel} during service hours ({supportHours}) for payment checks,
              delivery help, or kitchen escalations.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-3">
              {supportEmail ? (
                <Button asChild variant="primary" size="md">
                  <a href={`mailto:${supportEmail}`}>
                    <Mail aria-hidden="true" className="size-4" />
                    <span>Email {supportEmail}</span>
                  </a>
                </Button>
              ) : null}

              {whatsappUrl ? (
                <Button asChild variant="outline" size="md">
                  <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                    <MessageCircle aria-hidden="true" className="size-4" />
                    <span>WhatsApp Support</span>
                  </a>
                </Button>
              ) : null}

              {telHref && supportPhone ? (
                <Button asChild variant="outline" size="md">
                  <a href={telHref}>
                    <Phone aria-hidden="true" className="size-4" />
                    <span>Call {supportPhone}</span>
                  </a>
                </Button>
              ) : null}
            </div>

            {hasUnconfiguredOptionalChannels ? (
              <p
                role="note"
                className="border-border-subtle bg-bg text-text-secondary rounded-[var(--radius-md)] border px-3.5 py-2.5 text-xs leading-relaxed sm:text-sm"
              >
                {supportEmail
                  ? "Phone and WhatsApp helplines are not configured in this local environment. Please email us above or manage active orders directly from Your Orders."
                  : "Direct email, phone, and WhatsApp helplines are not configured in this local environment yet. Use Your Orders or My Tiffins above for live status and UTR updates."}
              </p>
            ) : null}
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="support-faq-heading" className="space-y-4">
        <div className="space-y-1">
          <h2
            id="support-faq-heading"
            className="font-display text-text-primary text-xl font-bold tracking-tight"
          >
            Frequently Asked Questions
          </h2>
          <p className="text-text-secondary text-sm">
            Answers stay synced with {brandConfig.name}&apos;s live cut-off, rollover, and refund
            rules.
          </p>
        </div>

        <SupportFaqAccordion />
      </section>
    </div>
  );
}
