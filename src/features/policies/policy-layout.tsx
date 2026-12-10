// src/features/policies/policy-layout.tsx
// Shared accessible policy layout with optional breadcrumbs, compact mobile hero, and single-row tabs.
import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { Badge, Card, CardContent, CardHeader } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils/cn";

export interface PolicyShellSectionProps {
  readonly activePolicy:
    "terms" | "privacy-policy" | "refund-policy" | "shipping-policy" | "food-safety";
  readonly badgeLabel: string;
  readonly headingId: string;
  readonly title: string;
  readonly summary: string;
  readonly icon: React.ReactNode;
  readonly breadcrumbLabel?: string | undefined;
  readonly children: React.ReactNode;
}

const POLICY_TABS = [
  { key: "terms", label: "Terms of Service", href: routes.public.terms },
  { key: "privacy-policy", label: "Privacy Policy", href: routes.public.privacyPolicy },
  { key: "refund-policy", label: "Refund Policy", href: routes.public.refundPolicy },
  { key: "shipping-policy", label: "Delivery Policy", href: routes.public.shippingPolicy },
  { key: "food-safety", label: "Food Safety", href: routes.public.foodSafety },
] as const;

/** Renders consistent editorial header, scrollable single-row cross-links, and support notice. */
export function PolicyPageLayout({
  activePolicy,
  badgeLabel,
  headingId,
  title,
  summary,
  icon,
  breadcrumbLabel,
  children,
}: PolicyShellSectionProps) {
  const supportEmail = brandConfig.contact.supportEmail;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-3.5 sm:space-y-6">
      {breadcrumbLabel ? (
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
          <span className="text-text-primary px-1 font-semibold">{breadcrumbLabel}</span>
        </nav>
      ) : null}

      <header
        aria-labelledby={headingId}
        className="border-border-subtle bg-surface sm:from-primary-subtle sm:via-surface sm:to-bg space-y-2 rounded-[var(--card-radius)] border p-4 sm:space-y-3 sm:bg-gradient-to-br sm:p-6"
      >
        <Badge variant="accent" className="hidden gap-1.5 sm:inline-flex">
          {icon}
          <span>{badgeLabel}</span>
        </Badge>

        <div className="space-y-1 sm:space-y-2">
          <h1
            id={headingId}
            className="font-display text-text-primary text-xl font-extrabold tracking-tight sm:text-3xl"
          >
            {title}
          </h1>
          <p className="text-text-secondary line-clamp-2 max-w-2xl text-xs leading-snug sm:line-clamp-none sm:text-base sm:leading-relaxed">
            {summary}
          </p>
        </div>

        <nav
          aria-label="Governance policy pages"
          className="-mx-1 flex scrollbar-none items-center gap-2 overflow-x-auto px-1 pt-0.5 whitespace-nowrap"
        >
          {POLICY_TABS.map((tab) => {
            const isActive = tab.key === activePolicy;
            return (
              <Link
                key={tab.key}
                href={tab.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] shrink-0 items-center rounded-[var(--badge-radius)] border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                  isActive
                    ? "border-primary bg-primary text-primary-fg font-semibold"
                    : "border-border-subtle bg-bg text-text-primary hover:bg-surface-muted"
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <div className="space-y-3.5 sm:space-y-5">{children}</div>

      <aside className="border-border-subtle bg-surface-muted rounded-[var(--card-radius)] border p-4 text-xs leading-relaxed">
        <p className="text-text-secondary">
          Questions about {brandConfig.name} marketplace policies? Reach{" "}
          {brandConfig.communications.supportLabel} at{" "}
          <a href={`mailto:${supportEmail}`} className="text-text-link font-medium underline">
            {supportEmail}
          </a>{" "}
          ({brandConfig.contact.grievanceResponseSla}, {brandConfig.contact.grievanceLocation}).
        </p>
      </aside>
    </div>
  );
}

/** Semantic H2 policy section card avoiding heading-level skips beneath page H1. */
export function PolicySectionCard({
  title,
  children,
}: {
  readonly title: string;
  readonly children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-text-primary text-lg leading-snug font-semibold tracking-tight">
          {title}
        </h2>
      </CardHeader>
      <CardContent className="text-text-secondary space-y-2.5 text-sm leading-relaxed">
        {children}
      </CardContent>
    </Card>
  );
}
