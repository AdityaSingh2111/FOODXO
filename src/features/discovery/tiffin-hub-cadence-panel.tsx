// src/features/discovery/tiffin-hub-cadence-panel.tsx
// Differentiated daily-tiffin cadence comparison and weekly sample menu preview strip for tiffin SEO hubs.
import { CalendarDays, Clock, Sparkles } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui";
import { routes } from "@/config/routes";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { DiscoveryKitchenSummary } from "@/lib/domain/kitchen-discovery";
import type { LocalityMergedEnrichment } from "@/lib/seo/locality-enrichment";

export interface TiffinHubCadencePanelProps {
  /** Locality or city display name for semantic headings. */
  readonly areaName: string;
  /** Optional DB-merged enrichment metrics surfacing slot coverage and lowest per-meal rate. */
  readonly enrichment?: LocalityMergedEnrichment | undefined;
  /** Verified kitchens whose weekly menu previews can be surfaced directly in SSR HTML. */
  readonly kitchens: readonly DiscoveryKitchenSummary[];
}

const TIFFIN_CADENCE_TIERS = [
  {
    id: "trial_3d",
    title: "3-Meal Trial Pack",
    cadence: "Flexible starter dabba",
    detail: "Sample a home kitchen's rotis, dal, sabzi, and spice profile before committing.",
  },
  {
    id: "weekly_6d",
    title: "6-Day Weekly Plan",
    cadence: "Monday–Saturday cadence",
    detail: "Ideal for weekday office lunches or dinners with pre-cutoff skip rollover.",
  },
  {
    id: "monthly_24d",
    title: "24-Meal Monthly Plan",
    cadence: "Best per-meal value",
    detail: "Rotating monthly home menus with vacation pause support and credit extensions.",
  },
] as const;

/**
 * Renders tiffin-specific subscription cadence tiers and rotating weekly menu previews
 * so `/tiffins/[city]/[slug]` provides distinct planner value from `/localities/[city]/[slug]`.
 */
export function TiffinHubCadencePanel({
  areaName,
  enrichment,
  kitchens,
}: TiffinHubCadencePanelProps) {
  const lowestPaise = enrichment?.signals.lowestPerMealPaise ?? null;
  const startingRateLabel =
    lowestPaise && lowestPaise > 0 ? `From ${formatInrFromPaise(lowestPaise)}/meal` : null;
  const menuPreviews = kitchens.filter((kitchen) => kitchen.weeklyMenuPreview !== null).slice(0, 3);

  return (
    <section
      aria-labelledby="tiffin-cadence-heading"
      className="border-border-subtle bg-surface space-y-4 rounded-[var(--card-radius)] border p-4 shadow-[var(--shadow-sm)] sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <h2
            id="tiffin-cadence-heading"
            className="font-display text-text-primary text-lg font-bold sm:text-xl"
          >
            {areaName} Tiffin Schedule &amp; Plan Options
          </h2>
          <p className="text-text-secondary text-xs sm:text-sm">
            Pre-booked homemade dabba subscriptions with IST cut-off protection and meal skips.
          </p>
        </div>
        {startingRateLabel ? (
          <Badge variant="success">
            <Sparkles aria-hidden="true" className="mr-1 size-3.5" />
            {startingRateLabel}
          </Badge>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {TIFFIN_CADENCE_TIERS.map((tier) => (
          <div
            key={tier.id}
            className="border-border-subtle bg-surface-muted space-y-1.5 rounded-[var(--radius-md)] border p-3.5"
          >
            <div className="flex items-center gap-1.5">
              <CalendarDays aria-hidden="true" className="text-primary size-4 shrink-0" />
              <h3 className="font-display text-text-primary text-sm font-bold">{tier.title}</h3>
            </div>
            <p className="text-primary text-xs font-semibold">{tier.cadence}</p>
            <p className="text-text-secondary text-xs leading-relaxed">{tier.detail}</p>
          </div>
        ))}
      </div>

      {menuPreviews.length > 0 ? (
        <div className="space-y-2 pt-1">
          <p className="text-text-primary flex items-center gap-1.5 text-xs font-semibold sm:text-sm">
            <Clock aria-hidden="true" className="text-primary size-4 shrink-0" />
            <span>Sample Rotating Weekly Menus in {areaName}</span>
          </p>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {menuPreviews.map((kitchen) => {
              const preview = kitchen.weeklyMenuPreview;
              if (!preview) return null;
              return (
                <Link
                  key={kitchen.id}
                  href={`${routes.public.kitchen(kitchen.slug)}?tab=plans`}
                  className="border-border-subtle bg-surface-raised hover:border-primary/40 focus-visible:outline-focus-ring flex min-h-[var(--control-hit-size)] flex-col justify-between gap-1.5 rounded-[var(--radius-md)] border p-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <div>
                    <span className="text-text-primary block text-xs font-bold">
                      {kitchen.displayName}
                    </span>
                    <span className="text-primary block text-xs font-medium">
                      {preview.planName} · {preview.mealSlot}
                    </span>
                  </div>
                  <p className="text-text-secondary line-clamp-2 text-xs">
                    Mon: {preview.menu.mon} · Wed: {preview.menu.wed}
                  </p>
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
