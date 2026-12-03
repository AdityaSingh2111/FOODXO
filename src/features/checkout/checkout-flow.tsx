// src/features/checkout/checkout-flow.tsx
// Client checkout experience rendering delivery selection, server-formula pricing, and idempotent order creation.
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CutoffCountdownBanner } from "@/components/patterns";
import { toast } from "@/components/ui";
import { routes } from "@/config/routes";
import { CheckoutAddressSection } from "@/features/checkout/checkout-address-section";
import {
  applyCartItemDelta,
  clearCheckoutCartStorage,
  computeCheckoutPricingPreview,
  runManualUpiOrderRequest,
  runRazorpayOrderRequest,
} from "@/features/checkout/checkout-helpers";
import { CheckoutEmptyBagCard, CheckoutItemsCard } from "@/features/checkout/checkout-items-card";
import { CheckoutSummaryCard } from "@/features/checkout/checkout-summary-card";
import { AddressFormModal } from "@/features/identity/address-form-modal";
import { createIdempotencyKey } from "@/lib/utils/idempotency";
import { formatIstServiceDate, formatIstTimeRange } from "@/lib/utils/ist-format";

import type { SelectedCheckoutRail } from "@/features/checkout/checkout-method-selector";
import type { CheckoutFlowProps } from "@/features/checkout/checkout-types";
import type { AddressView } from "@/features/identity/address-form-modal";
import type { AppResult } from "@/lib/errors/app-error";
import type { RazorpayLaunchPayload } from "@/lib/payments/razorpay-script";

export type { CheckoutFlowProps, CheckoutLineItemView } from "@/features/checkout/checkout-types";

/** Displays delivery address, pricing preview, and Razorpay + Manual UPI checkout flows. */
export function CheckoutFlow({
  kitchen,
  schedule,
  items,
  initialAddresses,
  localities,
  pricingConfig,
  paymentAvailability = { razorpayAvailable: false, manualUpiAvailable: true },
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
  const [selectedRail, setSelectedRail] = useState<SelectedCheckoutRail>(
    paymentAvailability.razorpayAvailable ? "razorpay" : "manual_upi"
  );
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    idempotencyKeyRef.current ??= createIdempotencyKey();
  }, []);

  const pricingResult = computeCheckoutPricingPreview(
    cartItems,
    pricingConfig,
    kitchen.commissionBps
  );

  function handleAdjustQuantity(menuScheduleItemId: string, delta: number) {
    if (isPlacing) return;
    setCartItems((prev) => applyCartItemDelta(prev, schedule.id, menuScheduleItemId, delta));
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

  async function handleRazorpayOrderRequest(): Promise<AppResult<RazorpayLaunchPayload>> {
    setSubmitError(null);
    setIsPlacing(true);
    try {
      const idempotencyKey = (idempotencyKeyRef.current ??= createIdempotencyKey());
      const res = await runRazorpayOrderRequest({
        cartItems,
        selectedAddressId,
        kitchenId: kitchen.id,
        scheduleId: schedule.id,
        idempotencyKey,
      });
      if (!res.ok) setSubmitError(res.error.message);
      return res;
    } finally {
      setIsPlacing(false);
    }
  }

  async function handlePlaceOrder() {
    setSubmitError(null);
    setIsPlacing(true);
    try {
      const idempotencyKey = (idempotencyKeyRef.current ??= createIdempotencyKey());
      const outcome = await runManualUpiOrderRequest({
        cartItems,
        selectedAddressId,
        kitchenId: kitchen.id,
        scheduleId: schedule.id,
        idempotencyKey,
      });
      if (!outcome.ok) {
        setSubmitError(outcome.message);
        toast.error(outcome.message);
        return;
      }
      toast.success("Order created! Complete UPI payment to place your order.");
      router.push(routes.customer.orderDetail(outcome.orderId));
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
            razorpayAvailable={paymentAvailability.razorpayAvailable}
            manualUpiAvailable={paymentAvailability.manualUpiAvailable}
            selectedRail={selectedRail}
            onSelectRail={setSelectedRail}
            onRazorpayOrder={() => handleRazorpayOrderRequest()}
            onClearCart={() => clearCheckoutCartStorage(schedule.id)}
            onGatewayError={setSubmitError}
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
