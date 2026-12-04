// src/app/checkout/page.tsx
// Non-indexed authenticated customer checkout route validating selected schedule items server-side.
import {
  CheckoutEmptyRouteState,
  buildCheckoutHeader,
  buildCheckoutLineItems,
  parseCheckoutItemQuantities,
} from "@/app/checkout/checkout-page-helpers";
import { SsrLoadFallback } from "@/components/patterns";
import { runtimeFallbackDefaults } from "@/config/defaults";
import { routes } from "@/config/routes";
import { CheckoutFlow } from "@/features/checkout/checkout-flow";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { readSingleQueryParam } from "@/lib/auth/safe-redirect";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { uuidSchema } from "@/lib/validation";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { getPublishedScheduleWithItems } from "@/server/domains/catalog/catalog.service";
import { listCurrentUserAddresses } from "@/server/domains/identity/identity.service";
import { getApprovedKitchenById } from "@/server/domains/kitchens/kitchens.service";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";
import { getEffectiveRuntimeConfig } from "@/server/domains/operations/operations.service";
import { getPaymentGatewayAvailability } from "@/server/domains/payments/razorpay-checkout.service";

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
  const requestedQuantities = parseCheckoutItemQuantities(itemsRaw);
  const kitchensHeader = buildCheckoutHeader(routes.public.kitchens, "Back to kitchens");

  if (!parsedScheduleId.success || requestedQuantities.size === 0) {
    return (
      <AuthenticatedMarketplaceShell chromeMode="transactional" mobileHeader={kitchensHeader}>
        <CheckoutEmptyRouteState
          title="Your checkout basket is empty"
          description="Select fresh dishes from an active home kitchen schedule to begin checkout."
          actionHref={routes.public.kitchens}
          actionLabel="Browse kitchens"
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
        <CheckoutEmptyRouteState
          title="Schedule no longer available"
          description="This meal schedule could not be loaded or is no longer accepting orders."
          actionHref={routes.public.kitchens}
          actionLabel="Browse kitchens"
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  const checkoutItems = buildCheckoutLineItems(schedule, requestedQuantities);
  const kitchenBackHeader = buildCheckoutHeader(
    routes.public.kitchen(kitchen.slug),
    `Back to ${kitchen.display_name}`,
    `Checkout · ${kitchen.display_name}`
  );

  if (checkoutItems.length === 0) {
    return (
      <AuthenticatedMarketplaceShell chromeMode="transactional" mobileHeader={kitchenBackHeader}>
        <CheckoutEmptyRouteState
          title="Selected dishes are unavailable"
          description="Return to the kitchen menu to choose currently published dishes."
          actionHref={routes.public.kitchen(kitchen.slug)}
          actionLabel={`Return to ${kitchen.display_name}`}
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  const checkoutDepsResult = await loadProtectedSsr(
    () =>
      Promise.all([
        listCurrentUserAddresses(),
        listActiveLocalities().catch(() => []),
        getEffectiveRuntimeConfig().catch(() => runtimeFallbackDefaults),
        getPaymentGatewayAvailability().catch(() => ({
          razorpayAvailable: false,
          manualUpiAvailable: true,
          keyId: null,
        })),
      ]),
    {
      context: "checkout.deps",
      loginNextPath: currentUrl,
    }
  );

  if (!checkoutDepsResult.ok) {
    return (
      <AuthenticatedMarketplaceShell chromeMode="transactional" mobileHeader={kitchenBackHeader}>
        <SsrLoadFallback
          kind={checkoutDepsResult.kind}
          title={
            checkoutDepsResult.kind === "forbidden"
              ? "Account access unavailable"
              : "Unable to load checkout"
          }
          description="We could not load your delivery addresses or payment options right now. Please try again."
          homeHref={routes.public.kitchen(kitchen.slug)}
          homeLabel={`Return to ${kitchen.display_name}`}
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  const [addressesRaw, localitiesRaw, effectiveConfig, gateway] = checkoutDepsResult.data;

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
