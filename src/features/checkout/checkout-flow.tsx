// src/features/checkout/checkout-flow.tsx
// Client checkout experience rendering delivery selection, server-formula pricing, and idempotent order creation.
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CutoffCountdownBanner } from "@/components/patterns";
import { toast } from "@/components/ui";
import { routes } from "@/config/routes";
import { CheckoutAddressSection } from "@/features/checkout/checkout-address-section";
import { CheckoutEmptyBagCard, CheckoutItemsCard } from "@/features/checkout/checkout-items-card";
import { CheckoutSummaryCard } from "@/features/checkout/checkout-summary-card";
import { AddressFormModal } from "@/features/identity/address-form-modal";
import { adjustSessionCartItemQuantity, readSessionCartSnapshot } from "@/lib/cart/session-cart";
import { calculateOrderPricing } from "@/lib/domain/pricing.engine";
import { createIdempotencyKey } from "@/lib/utils/idempotency";
import { formatIstServiceDate, formatIstTimeRange } from "@/lib/utils/ist-format";
import { placeOrderAction } from "@/server/actions/checkout.actions";

import type { CheckoutFlowProps } from "@/features/checkout/checkout-types";
import type { AddressView } from "@/features/identity/address-form-modal";

export type { CheckoutFlowProps, CheckoutLineItemView } from "@/features/checkout/checkout-types";

/**
 * Displays delivery selection, transparent `calculateOrderPricing()` breakdown, and places
 * Stage-1 manual UPI orders via `placeOrderAction` using a per-attempt idempotency key.
 */
export function CheckoutFlow({
  kitchen,
  schedule,
  items,
  initialAddresses,
  localities,
  pricingConfig,
}: CheckoutFlowProps) {
  const router = useRouter();
  const [addresses, setAddresses] = useState<readonly AddressView[]>(initialAddresses);
  const matchingInitial = initialAddresses.find((a) => a.localityId === kitchen.localityId);
  const [selectedAddressId, setSelectedAddressId] = useState<string>(
    matchingInitial?.id ?? initialAddresses[0]?.id ?? ""
  );
  const [cartItems, setCartItems] = useState(items);
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPlacing, setIsPlacing] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    idempotencyKeyRef.current ??= createIdempotencyKey();
  }, []);

  const pricingResult =
    cartItems.length > 0
      ? calculateOrderPricing({
          items: cartItems.map((item) => ({
            unitPricePaise: item.unitPricePaise,
            packagingFeePaise: item.packagingFeePaise,
            quantity: item.quantity,
          })),
          deliveryFeePaise: pricingConfig.deliveryFeePaise,
          freeDeliveryThresholdPaise: pricingConfig.freeDeliveryThresholdPaise,
          commissionBps: kitchen.commissionBps,
          foodTaxBps: pricingConfig.foodTaxBps,
          deliveryTaxBps: pricingConfig.deliveryTaxBps,
        })
      : null;

  function handleAdjustQuantity(menuScheduleItemId: string, delta: number) {
    if (isPlacing) return;
    setCartItems((prev) =>
      prev.flatMap((item) => {
        if (item.menuScheduleItemId !== menuScheduleItemId) return [item];
        const maxQty = item.maxAllowed ?? Math.max(10, item.quantity);
        const nextQty = Math.min(maxQty, Math.max(0, item.quantity + delta));
        return nextQty > 0 ? [{ ...item, quantity: nextQty }] : [];
      })
    );
    if (readSessionCartSnapshot().scheduleId === schedule.id) {
      adjustSessionCartItemQuantity(menuScheduleItemId, delta);
    }
    idempotencyKeyRef.current = createIdempotencyKey();
    setSubmitError(null);
  }

  function handleSelectAddress(addressId: string) {
    if (addressId !== selectedAddressId) {
      idempotencyKeyRef.current = createIdempotencyKey();
      setSubmitError(null);
    }
    setSelectedAddressId(addressId);
  }

  function handleSavedAddress(saved: AddressView) {
    setAddresses((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
    handleSelectAddress(saved.id);
    router.refresh();
  }

  async function handlePlaceOrder() {
    setSubmitError(null);
    if (cartItems.length === 0) {
      setSubmitError("Add at least one dish before placing your order.");
      return;
    }
    if (!selectedAddressId) {
      setSubmitError("Select or add a delivery address before placing your order.");
      return;
    }

    const idempotencyKey = (idempotencyKeyRef.current ??= createIdempotencyKey());

    setIsPlacing(true);
    try {
      const result = await placeOrderAction({
        addressId: selectedAddressId,
        kitchenId: kitchen.id,
        scheduleId: schedule.id,
        items: cartItems.map((item) => ({
          menuScheduleItemId: item.menuScheduleItemId,
          quantity: item.quantity,
        })),
        idempotencyKey,
      });

      if (!result.ok) {
        setSubmitError(result.error.message);
        toast.error(result.error.message);
        return;
      }

      try {
        window.sessionStorage.removeItem(`homefood.cart.${schedule.id}`);
      } catch {
        // Ignore sessionStorage restrictions.
      }

      toast.success("Order created! Complete UPI payment to place your order.");
      router.push(routes.customer.orderDetail(result.data.order_id));
    } catch {
      const fallback = "Unable to place order right now. Please try again.";
      setSubmitError(fallback);
      toast.error(fallback);
    } finally {
      setIsPlacing(false);
    }
  }

  const selectedAddress = addresses.find((addr) => addr.id === selectedAddressId) ?? null;
  const localityMismatch =
    selectedAddress !== null && selectedAddress.localityId !== kitchen.localityId;

  if (cartItems.length === 0 || !pricingResult) {
    return <CheckoutEmptyBagCard kitchenName={kitchen.displayName} kitchenSlug={kitchen.slug} />;
  }

  if (!pricingResult.ok) {
    return (
      <div
        role="alert"
        className="border-error/30 bg-error-bg text-error rounded-[var(--card-radius)] border p-4 text-sm font-medium"
      >
        {pricingResult.error.message}
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="space-y-2">
        <div className="sr-only lg:not-sr-only lg:space-y-1.5">
          <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
            Checkout — {kitchen.displayName}
          </h1>
          <p className="text-text-secondary text-sm capitalize">
            {schedule.mealSlot} · {formatIstServiceDate(schedule.serviceDate)} ·{" "}
            {formatIstTimeRange(schedule.deliveryWindowStart, schedule.deliveryWindowEnd)}
          </p>
        </div>
        <CutoffCountdownBanner
          cutoffAt={schedule.orderCutoffAt}
          slotLabel={schedule.mealSlot}
          className="px-3.5 py-2 text-xs sm:px-4 sm:py-3 sm:text-sm"
        />
      </div>

      {submitError ? (
        <div
          role="alert"
          className="border-error/30 bg-error-bg text-error rounded-[var(--card-radius)] border px-4 py-3 text-sm font-medium"
        >
          {submitError}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-6">
        <section
          aria-labelledby="checkout-details-heading"
          className="space-y-3 lg:col-span-2 lg:space-y-4"
        >
          <h2 id="checkout-details-heading" className="sr-only">
            Delivery and dish details
          </h2>
          <CheckoutAddressSection
            kitchenLocalityId={kitchen.localityId}
            kitchenName={kitchen.displayName}
            addresses={addresses}
            selectedAddressId={selectedAddressId}
            canAddAddress={localities.length > 0}
            onSelectAddress={handleSelectAddress}
            onOpenAddModal={() => setAddressModalOpen(true)}
          />
          <CheckoutItemsCard
            items={cartItems}
            kitchenSlug={kitchen.slug}
            disabled={isPlacing}
            onAdjustQuantity={handleAdjustQuantity}
          />
        </section>

        <section aria-labelledby="checkout-summary-heading" className="lg:col-span-1">
          <h2 id="checkout-summary-heading" className="sr-only">
            Pricing breakdown
          </h2>
          <CheckoutSummaryCard
            breakdown={pricingResult.data}
            minOrderPaise={pricingConfig.minOrderPaise}
            freeDeliveryThresholdPaise={pricingConfig.freeDeliveryThresholdPaise}
            canSubmit={addresses.length > 0 && !localityMismatch && cartItems.length > 0}
            isSubmitting={isPlacing}
            onSubmit={() => void handlePlaceOrder()}
          />
        </section>
      </div>

      {addressModalOpen ? (
        <AddressFormModal
          open={addressModalOpen}
          onOpenChange={setAddressModalOpen}
          localities={localities}
          defaultLocalityId={kitchen.localityId}
          onSaved={handleSavedAddress}
        />
      ) : null}
    </div>
  );
}
