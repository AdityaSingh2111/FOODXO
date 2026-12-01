// src/features/policies/policy-layout.tsx
// Shared accessible header and cross-navigation strip across public governance policy pages.
import Link from "next/link";

import { Badge, Card, CardContent, CardHeader } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils/cn";

export interface PolicyShellSectionProps {
  readonly activePolicy: "terms" | "privacy-policy" | "refund-policy" | "food-safety";
  readonly badgeLabel: string;
  readonly headingId: string;
  readonly title: string;
  readonly summary: string;
  readonly icon: React.ReactNode;
  readonly children: React.ReactNode;
}

const POLICY_TABS = [
  { key: "terms", label: "Terms of Service", href: routes.public.terms },
  { key: "privacy-policy", label: "Privacy Policy", href: routes.public.privacyPolicy },
  { key: "refund-policy", label: "Refund Policy", href: routes.public.refundPolicy },
  { key: "food-safety", label: "Food Safety", href: routes.public.foodSafety },
] as const;

/** Renders consistent editorial header, cross-links, and support notice for public policies. */
export function PolicyPageLayout({
  activePolicy,
  badgeLabel,
  headingId,
  title,
  summary,
  icon,
  children,
}: PolicyShellSectionProps) {
  const supportEmail = brandConfig.communications.supportEmail;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header
        aria-labelledby={headingId}
        className="border-border-subtle from-primary-subtle via-surface to-bg space-y-4 rounded-[var(--card-radius)] border bg-gradient-to-br p-6 sm:p-8"
      >
        <Badge variant="accent" className="gap-1.5">
          {icon}
          <span>{badgeLabel}</span>
        </Badge>

        <div className="space-y-2">
          <h1
            id={headingId}
            className="font-display text-text-primary text-2xl font-extrabold tracking-tight sm:text-3xl"
          >
            {title}
          </h1>
          <p className="text-text-secondary max-w-2xl text-sm leading-relaxed sm:text-base">
            {summary}
          </p>
        </div>

        <nav aria-label="Governance policy pages" className="flex flex-wrap gap-2 pt-1">
          {POLICY_TABS.map((tab) => {
            const isActive = tab.key === activePolicy;
            return (
              <Link
                key={tab.key}
                href={tab.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center rounded-[var(--badge-radius)] border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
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

      <div className="space-y-5">{children}</div>

      <aside className="border-border-subtle bg-surface-muted rounded-[var(--card-radius)] border p-4 text-xs leading-relaxed">
        <p className="text-text-secondary">
          Questions about {brandConfig.name} marketplace policies? Reach{" "}
          {brandConfig.communications.supportLabel}
          {supportEmail ? (
            <>
              {" "}
              at{" "}
              <a href={`mailto:${supportEmail}`} className="text-text-link font-medium underline">
                {supportEmail}
              </a>
            </>
          ) : (
            " via your active order or subscription help links"
          )}
          .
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
