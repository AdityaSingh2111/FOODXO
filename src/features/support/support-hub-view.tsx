// src/features/support/support-hub-view.tsx
// Centralized /support Contact & FAQ Hub prioritizing direct channels above routing cards and FAQs.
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

export interface SupportHubViewProps {
  readonly disputeDeskSlot?: React.ReactNode | undefined;
}

/**
 * Renders the `/support` Contact & FAQ Hub with compact hero and direct channels surfaced above FAQs.
 */
export function SupportHubView({ disputeDeskSlot }: SupportHubViewProps = {}) {
  const { supportEmail, supportPhone, whatsappUrl, supportHours, supportLabel } =
    brandConfig.communications;
  const resolvedEmail = supportEmail ?? brandConfig.contact.supportEmail;
  const telHref = supportPhone ? `tel:${supportPhone.replace(/[^\d+]/g, "")}` : null;
  const hasUnconfiguredOptionalChannels = !supportPhone || !whatsappUrl;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 sm:space-y-7">
      <header
        aria-labelledby="support-hub-heading"
        className="border-border-subtle bg-surface sm:from-primary-subtle sm:via-surface sm:to-bg space-y-1.5 rounded-[var(--card-radius)] border p-4 sm:space-y-3 sm:bg-gradient-to-br sm:p-6"
      >
        <Badge variant="accent" className="hidden gap-1.5 sm:inline-flex">
          <LifeBuoy aria-hidden="true" className="size-3.5" />
          <span>{supportLabel}</span>
        </Badge>

        <div className="space-y-1 sm:space-y-2">
          <h1
            id="support-hub-heading"
            className="font-display text-text-primary text-xl font-extrabold tracking-tight sm:text-3xl"
          >
            Help &amp; Support Hub
          </h1>
          <p className="text-text-secondary max-w-2xl text-xs leading-snug sm:text-base sm:leading-relaxed">
            Reach our support team directly or browse {brandConfig.name} cut-off, UTR verification,
            and refund guides.
          </p>
        </div>
      </header>

      <section aria-labelledby="direct-contact-heading">
        <Card className="bg-surface">
          <CardHeader className="space-y-1.5 p-4 sm:space-y-2 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="direct-contact-heading"
                className="font-display text-text-primary text-lg font-bold tracking-tight sm:text-xl"
              >
                Direct Support Channels
              </h2>
              <Badge variant="neutral" className="gap-1.5">
                <Clock aria-hidden="true" className="size-3.5" />
                <span>{supportHours}</span>
              </Badge>
            </div>
            <CardDescription className="text-xs sm:text-sm">
              Reach {supportLabel} during service hours ({supportHours}) for payment checks,
              delivery help, or kitchen escalations.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3 p-4 pt-0 sm:space-y-4 sm:p-6 sm:pt-0">
            <div className="flex flex-wrap gap-2.5 sm:gap-3">
              <Button asChild variant="primary" size="md">
                <a href={`mailto:${resolvedEmail}`}>
                  <Mail aria-hidden="true" className="size-4" />
                  <span>Email {resolvedEmail}</span>
                </a>
              </Button>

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
                className="border-border-subtle bg-bg text-text-secondary rounded-[var(--radius-md)] border px-3.5 py-2 text-xs leading-relaxed sm:py-2.5 sm:text-sm"
              >
                Need help with an order? Email our support desk and we will respond promptly.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </section>

      {disputeDeskSlot ? (
        <section aria-labelledby="support-dispute-desk-heading">
          <h2 id="support-dispute-desk-heading" className="sr-only">
            Order and tiffin support desk
          </h2>
          {disputeDeskSlot}
        </section>
      ) : null}

      <section aria-labelledby="quick-help-heading" className="space-y-3 sm:space-y-4">
        <h2
          id="quick-help-heading"
          className="font-display text-text-primary text-lg font-bold tracking-tight sm:text-xl"
        >
          Quick-Help Routing
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-3">
          {QUICK_HELP_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Card key={card.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-2 p-4 sm:p-6">
                  <div className="bg-primary-subtle text-primary inline-flex size-10 items-center justify-center rounded-[var(--radius-md)]">
                    <Icon aria-hidden="true" className="size-5" />
                  </div>
                  <CardTitle className="text-base">{card.title}</CardTitle>
                  <CardDescription className="leading-relaxed">{card.description}</CardDescription>
                </CardHeader>

                <CardFooter className="flex-wrap gap-2 px-4 pt-1 pb-4 sm:px-6 sm:pt-2 sm:pb-6">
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

      <section aria-labelledby="support-faq-heading" className="space-y-3 sm:space-y-4">
        <div className="space-y-1">
          <h2
            id="support-faq-heading"
            className="font-display text-text-primary text-lg font-bold tracking-tight sm:text-xl"
          >
            Frequently Asked Questions
          </h2>
          <p className="text-text-secondary text-xs sm:text-sm">
            Answers stay synced with {brandConfig.name}&apos;s live cut-off, rollover, and refund
            rules.
          </p>
        </div>

        <SupportFaqAccordion />
      </section>
    </div>
  );
}
