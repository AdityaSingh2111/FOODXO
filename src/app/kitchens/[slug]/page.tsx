// src/app/kitchens/[slug]/page.tsx
// Public kitchen detail page with XSS-safe JSON-LD structured data, cut-off banners, and portion cart builder.
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge, Button, StatusIndicator } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { KitchenStickySubheader } from "@/features/discovery/kitchen-sticky-subheader";
import { ShareKitchenButton } from "@/features/discovery/share-kitchen-button";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { KitchenStorefrontTabs } from "@/features/subscriptions/kitchen-storefront-tabs";
import { readSingleQueryParam } from "@/lib/auth/safe-redirect";
import { buildPageMetadata } from "@/lib/seo/metadata";
import {
  buildBreadcrumbJsonLd,
  buildKitchenJsonLd,
  serializeJsonLd,
} from "@/lib/seo/structured-data";
import { DIETARY_TYPES } from "@/lib/validation";
import { getOptionalSessionUser } from "@/server/auth/session";
import { listPublishedKitchenSchedulesWithItems } from "@/server/domains/catalog/catalog.service";
import { listCurrentUserAddresses } from "@/server/domains/identity/identity.service";
import { getActiveKitchenBySlug } from "@/server/domains/kitchens/kitchens.service";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";
import { getEffectiveRuntimeConfig } from "@/server/domains/operations/operations.service";
import { listKitchenTiffinPlans } from "@/server/domains/subscriptions/subscriptions.service";

import type { KitchenScheduleView } from "@/features/discovery/schedule-cart-builder";
import type { DietaryType } from "@/lib/validation/catalog.schema";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

interface KitchenDetailPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string | string[] | undefined }>;
}

function normalizeDietaryType(raw: string): DietaryType {
  return (DIETARY_TYPES as readonly string[]).includes(raw) ? (raw as DietaryType) : "veg";
}

function getIstDateIso(daysAhead: number): string {
  return new Date(Date.now() + 5.5 * 3600 * 1000 + daysAhead * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

export async function generateMetadata({ params }: KitchenDetailPageProps): Promise<Metadata> {
  const { slug } = await params;

  try {
    const kitchen = await getActiveKitchenBySlug(slug);
    return buildPageMetadata({
      title: kitchen.display_name,
      description: kitchen.description,
      canonicalPath: routes.public.kitchen(kitchen.slug),
    });
  } catch {
    return buildPageMetadata({
      title: "Kitchen not found",
      description: "The requested home kitchen could not be found.",
      canonicalPath: routes.public.kitchens,
      noIndex: true,
    });
  }
}

/**
 * Kitchen detail & daily meal schedule ordering route with structured Schema.org metadata.
 */
export default async function KitchenDetailPage({ params, searchParams }: KitchenDetailPageProps) {
  const [{ slug }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const tabParam = readSingleQueryParam(resolvedSearchParams.tab);
  const initialTab: "single-meals" | "tiffin-plans" =
    tabParam === "plans" ? "tiffin-plans" : "single-meals";

  let kitchen: Awaited<ReturnType<typeof getActiveKitchenBySlug>>;
  try {
    kitchen = await getActiveKitchenBySlug(slug);
  } catch {
    notFound();
  }

  const sessionUser = await getOptionalSessionUser();
  const [schedulesRaw, localities, effectiveConfig, tiffinPlans, rawAddresses] = await Promise.all([
    listPublishedKitchenSchedulesWithItems(kitchen.id),
    listActiveLocalities(),
    getEffectiveRuntimeConfig(),
    listKitchenTiffinPlans(kitchen.id),
    sessionUser ? listCurrentUserAddresses() : Promise.resolve([]),
  ]);
  const customerAddresses = rawAddresses.map((a) => ({
    id: a.id,
    label: a.label,
    line1: a.line1,
    pincode: a.pincode,
    isDefault: a.is_default,
  }));

  const locality = localities.find((loc) => loc.id === kitchen.locality_id);
  const baseUrl = brandConfig.urls.siteUrl;

  const kitchenJsonLd = buildKitchenJsonLd({
    name: kitchen.display_name,
    description: kitchen.description,
    url: `${baseUrl}${routes.public.kitchen(kitchen.slug)}`,
    ...(locality ? { localityName: locality.name } : {}),
    ...(kitchen.fssai_number ? { fssaiLicenseNumber: kitchen.fssai_number } : {}),
  });

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Kitchens", url: `${baseUrl}${routes.public.kitchens}` },
    { name: kitchen.display_name, url: `${baseUrl}${routes.public.kitchen(kitchen.slug)}` },
  ]);

  const schedules: KitchenScheduleView[] = schedulesRaw.map((schedule) => ({
    id: schedule.id,
    serviceDate: schedule.service_date,
    mealSlot: schedule.meal_slot,
    orderCutoffAt: schedule.order_cutoff_at,
    deliveryWindowStart: schedule.delivery_window_start,
    deliveryWindowEnd: schedule.delivery_window_end,
    items: schedule.menu_schedule_items
      .filter((item) => item.menu_items && item.menu_items.is_active)
      .map((item) => {
        const dish = item.menu_items;
        return {
          menuScheduleItemId: item.id,
          menuItemId: item.menu_item_id,
          name: dish?.name ?? "Meal item",
          description: dish?.description ?? "",
          portionDescription: dish?.portion_description ?? "1 portion",
          dietaryType: normalizeDietaryType(dish?.dietary_type ?? "veg"),
          allergenTags: dish?.allergen_tags ?? [],
          unitPricePaise: item.override_price_paise ?? dish?.base_price_paise ?? 0,
          packagingFeePaise: dish?.packaging_fee_paise ?? 0,
          remainingPortions: Math.max(
            0,
            item.total_portions - item.reserved_portions - item.sold_portions
          ),
          maxPerOrder: item.max_per_order,
          imageUrl: dish?.photo_url ?? null,
          photoUrl: dish?.photo_url ?? null,
          category: dish?.category ?? schedule.meal_slot,
        };
      }),
  }));

  return (
    <AuthenticatedMarketplaceShell activeLocalitySlug={locality?.slug}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(kitchenJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />

      <KitchenStickySubheader
        kitchenName={kitchen.display_name}
        isAcceptingOrders={kitchen.is_accepting_orders}
      />

      <nav aria-label="Breadcrumb" className="text-text-secondary flex items-center gap-2 text-sm">
        <Button asChild variant="ghost" size="md" className="px-2">
          <Link href={routes.public.kitchens}>All kitchens</Link>
        </Button>
        {locality ? (
          <>
            <span aria-hidden="true">/</span>
            <Link
              href={`${routes.public.kitchens}?locality=${encodeURIComponent(locality.slug)}`}
              className="hover:text-text-primary inline-flex min-h-[var(--control-hit-size)] items-center px-1"
            >
              {locality.name}
            </Link>
          </>
        ) : null}
      </nav>

      <header className="border-border-subtle bg-surface space-y-3 rounded-[var(--card-radius)] border p-5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            {locality ? (
              <p className="text-text-secondary text-xs font-medium tracking-wide uppercase">
                {locality.name} · {locality.city}
              </p>
            ) : null}
            <h1 className="font-display text-text-primary text-[length:var(--text-editorial)] leading-[var(--text-editorial--line-height)] font-bold tracking-[var(--text-editorial--letter-spacing)]">
              {kitchen.display_name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <StatusIndicator
              label={kitchen.is_accepting_orders ? "Accepting orders" : "Paused"}
              tone={kitchen.is_accepting_orders ? "success" : "neutral"}
            />
            <ShareKitchenButton
              kitchenName={kitchen.display_name}
              kitchenSlug={kitchen.slug}
              baseUrl={baseUrl}
            />
          </div>
        </div>

        <p className="text-text-secondary max-w-3xl text-sm leading-relaxed sm:text-base">
          {kitchen.description}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {kitchen.is_pure_veg ? <Badge variant="success">100% Pure Veg Kitchen</Badge> : null}
          {kitchen.fssai_number ? (
            <Badge variant="success" className="gap-1.5">
              <ShieldCheck aria-hidden="true" className="size-3.5" />
              <span>FSSAI License: {kitchen.fssai_number}</span>
            </Badge>
          ) : null}
        </div>
      </header>

      <KitchenStorefrontTabs
        kitchenId={kitchen.id}
        kitchenSlug={kitchen.slug}
        kitchenName={kitchen.display_name}
        isAcceptingOrders={kitchen.is_accepting_orders}
        schedules={schedules}
        minOrderPaise={effectiveConfig.minOrderPaise}
        freeDeliveryThresholdPaise={effectiveConfig.freeDeliveryThresholdPaise}
        tiffinPlans={tiffinPlans}
        addresses={customerAddresses}
        isAuthenticated={sessionUser !== null}
        defaultStartDate={getIstDateIso(1)}
        maxStartDate={getIstDateIso(60)}
        initialTab={initialTab}
      />
    </AuthenticatedMarketplaceShell>
  );
}
