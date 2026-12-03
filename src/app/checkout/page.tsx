// src/app/checkout/page.tsx
// Non-indexed authenticated customer checkout route validating selected schedule items server-side.
import { ShoppingBag } from "lucide-react";
import Link from "next/link";

import { Button, EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { CheckoutFlow } from "@/features/checkout/checkout-flow";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { readSingleQueryParam } from "@/lib/auth/safe-redirect";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { DIETARY_TYPES, uuidSchema } from "@/lib/validation";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { getPublishedScheduleWithItems } from "@/server/domains/catalog/catalog.service";
import { listCurrentUserAddresses } from "@/server/domains/identity/identity.service";
import { getApprovedKitchenById } from "@/server/domains/kitchens/kitchens.service";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";
import { getEffectiveRuntimeConfig } from "@/server/domains/operations/operations.service";
import { getPaymentGatewayAvailability } from "@/server/domains/payments/razorpay-checkout.service";

import type { CheckoutLineItemView } from "@/features/checkout/checkout-flow";
import type { DietaryType } from "@/lib/validation/catalog.schema";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Checkout",
  description: "Confirm your delivery address and review itemised totals before UPI payment.",
  canonicalPath: routes.customer.checkout,
  noIndex: true,
});

interface CheckoutPageProps {
  searchParams: Promise<{
    kitchenId?: string | string[] | undefined;
    scheduleId?: string | string[] | undefined;
    items?: string | string[] | undefined;
  }>;
}

function parseItemQuantities(rawItems: string | undefined): Map<string, number> {
  const result = new Map<string, number>();
  if (!rawItems) {
    return result;
  }

  for (const part of rawItems.split(",")) {
    const [rawId, rawQty] = part.split(":");
    const idCheck = uuidSchema.safeParse(rawId?.trim());
    const qty = Number.parseInt(rawQty ?? "", 10);
    if (idCheck.success && Number.isInteger(qty) && qty > 0 && qty <= 50) {
      result.set(idCheck.data, qty);
    }
  }

  return result;
}

function normalizeDietaryType(raw: string): DietaryType {
  return (DIETARY_TYPES as readonly string[]).includes(raw) ? (raw as DietaryType) : "veg";
}

function checkoutHeader(backHref: string, backLabel: string, title = "Checkout") {
  return { title, backHref, backLabel, showAccount: false } as const;
}

/**
 * Authenticated customer checkout route (`/checkout`).
 */
export default async function CheckoutPage({ searchParams }: CheckoutPageProps) {
  const resolved = await searchParams;
  const scheduleIdRaw = readSingleQueryParam(resolved.scheduleId);
  const kitchenIdRaw = readSingleQueryParam(resolved.kitchenId);
  const itemsRaw = readSingleQueryParam(resolved.items);

  const queryParts = new URLSearchParams();
  if (kitchenIdRaw) queryParts.set("kitchenId", kitchenIdRaw);
  if (scheduleIdRaw) queryParts.set("scheduleId", scheduleIdRaw);
  if (itemsRaw) queryParts.set("items", itemsRaw);
  const currentUrl =
    queryParts.size > 0
      ? `${routes.customer.checkout}?${queryParts.toString()}`
      : routes.customer.checkout;

  await requireAuthenticatedUser(currentUrl);

  const parsedScheduleId = uuidSchema.safeParse(scheduleIdRaw);
  const requestedQuantities = parseItemQuantities(itemsRaw);
  const kitchensHeader = checkoutHeader(routes.public.kitchens, "Back to kitchens");

  if (!parsedScheduleId.success || requestedQuantities.size === 0) {
    return (
      <AuthenticatedMarketplaceShell chromeMode="transactional" mobileHeader={kitchensHeader}>
        <EmptyState
          icon={<ShoppingBag className="size-5" />}
          title="Your checkout basket is empty"
          description="Select fresh dishes from an active home kitchen schedule to begin checkout."
          action={
            <Button asChild size="md">
              <Link href={routes.public.kitchens}>Browse kitchens</Link>
            </Button>
          }
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  let schedule: Awaited<ReturnType<typeof getPublishedScheduleWithItems>> | null = null;
  let kitchen: Awaited<ReturnType<typeof getApprovedKitchenById>> | null = null;

  try {
    schedule = await getPublishedScheduleWithItems(parsedScheduleId.data);
    kitchen = await getApprovedKitchenById(schedule.kitchen_id);
  } catch {
    schedule = null;
    kitchen = null;
  }

  if (!schedule || !kitchen) {
    return (
      <AuthenticatedMarketplaceShell chromeMode="transactional" mobileHeader={kitchensHeader}>
        <EmptyState
          icon={<ShoppingBag className="size-5" />}
          title="Schedule no longer available"
          description="This meal schedule could not be loaded or is no longer accepting orders."
          action={
            <Button asChild size="md">
              <Link href={routes.public.kitchens}>Browse kitchens</Link>
            </Button>
          }
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  const checkoutItems: CheckoutLineItemView[] = schedule.menu_schedule_items
    .filter((entry) => entry.menu_items && requestedQuantities.has(entry.id))
    .map((entry) => {
      const dish = entry.menu_items;
      const remaining = Math.max(
        0,
        entry.total_portions - entry.reserved_portions - entry.sold_portions
      );
      return {
        menuScheduleItemId: entry.id,
        name: dish?.name ?? "Meal item",
        portionDescription: dish?.portion_description ?? "1 portion",
        dietaryType: normalizeDietaryType(dish?.dietary_type ?? "veg"),
        unitPricePaise: entry.override_price_paise ?? dish?.base_price_paise ?? 0,
        packagingFeePaise: dish?.packaging_fee_paise ?? 0,
        quantity: requestedQuantities.get(entry.id) ?? 1,
        maxAllowed: Math.max(1, Math.min(remaining, entry.max_per_order)),
      };
    });

  const kitchenBackHeader = checkoutHeader(
    routes.public.kitchen(kitchen.slug),
    `Back to ${kitchen.display_name}`,
    `Checkout · ${kitchen.display_name}`
  );

  if (checkoutItems.length === 0) {
    return (
      <AuthenticatedMarketplaceShell chromeMode="transactional" mobileHeader={kitchenBackHeader}>
        <EmptyState
          icon={<ShoppingBag className="size-5" />}
          title="Selected dishes are unavailable"
          description="Return to the kitchen menu to choose currently published dishes."
          action={
            <Button asChild size="md">
              <Link href={routes.public.kitchen(kitchen.slug)}>
                Return to {kitchen.display_name}
              </Link>
            </Button>
          }
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  const [addressesRaw, localitiesRaw, effectiveConfig, gateway] = await Promise.all([
    listCurrentUserAddresses(),
    listActiveLocalities(),
    getEffectiveRuntimeConfig(),
    getPaymentGatewayAvailability(),
  ]);

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="transactional"
      hasStickyActionBar
      mobileHeader={kitchenBackHeader}
    >
      <CheckoutFlow
        kitchen={{
          id: kitchen.id,
          slug: kitchen.slug,
          displayName: kitchen.display_name,
          localityId: kitchen.locality_id,
          commissionBps: kitchen.commission_bps,
        }}
        schedule={{
          id: schedule.id,
          serviceDate: schedule.service_date,
          mealSlot: schedule.meal_slot,
          orderCutoffAt: schedule.order_cutoff_at,
          deliveryWindowStart: schedule.delivery_window_start,
          deliveryWindowEnd: schedule.delivery_window_end,
        }}
        items={checkoutItems}
        initialAddresses={addressesRaw.map((addr) => ({
          id: addr.id,
          localityId: addr.locality_id,
          label: addr.label,
          recipientName: addr.recipient_name,
          recipientPhone: addr.recipient_phone,
          line1: addr.line1,
          line2: addr.line2,
          landmark: addr.landmark,
          pincode: addr.pincode,
        }))}
        localities={localitiesRaw.map((loc) => ({
          id: loc.id,
          name: loc.name,
          city: loc.city,
        }))}
        pricingConfig={{
          minOrderPaise: effectiveConfig.minOrderPaise,
          deliveryFeePaise: effectiveConfig.deliveryFeePaise,
          freeDeliveryThresholdPaise: effectiveConfig.freeDeliveryThresholdPaise,
          foodTaxBps: effectiveConfig.foodTaxBps,
          deliveryTaxBps: effectiveConfig.deliveryTaxBps,
        }}
        paymentAvailability={{
          razorpayAvailable: gateway.razorpayAvailable,
          manualUpiAvailable: gateway.manualUpiAvailable,
        }}
      />
    </AuthenticatedMarketplaceShell>
  );
}
