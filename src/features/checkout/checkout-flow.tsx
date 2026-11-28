// src/features/checkout/checkout-flow.tsx
// Client checkout experience rendering delivery selection, server-formula pricing, and idempotent order creation.
"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { CutoffCountdownBanner, DietaryMark, MoneyDisplay } from "@/components/patterns";
import { Card, CardContent, CardHeader, CardTitle, toast } from "@/components/ui";
import { routes } from "@/config/routes";
import { CheckoutAddressSection } from "@/features/checkout/checkout-address-section";
import { CheckoutSummaryCard } from "@/features/checkout/checkout-summary-card";
import { AddressFormModal } from "@/features/identity/address-form-modal";
import { calculateOrderPricing } from "@/lib/domain/pricing.engine";
import { formatIstServiceDate, formatIstTimeRange } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";
import { placeOrderAction } from "@/server/actions/checkout.actions";

import type { AddressView, LocalityOption } from "@/features/identity/address-form-modal";
import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface CheckoutLineItemView {
  readonly menuScheduleItemId: string;
  readonly name: string;
  readonly portionDescription: string;
  readonly dietaryType: DietaryType;
  readonly unitPricePaise: number;
  readonly packagingFeePaise: number;
  readonly quantity: number;
}

export interface CheckoutFlowProps {
  readonly kitchen: {
    readonly id: string;
    readonly slug: string;
    readonly displayName: string;
    readonly localityId: string;
    readonly commissionBps: number;
  };
  readonly schedule: {
    readonly id: string;
    readonly serviceDate: string;
    readonly mealSlot: string;
    readonly orderCutoffAt: string;
    readonly deliveryWindowStart: string;
    readonly deliveryWindowEnd: string;
  };
  readonly items: readonly CheckoutLineItemView[];
  readonly initialAddresses: readonly AddressView[];
  readonly localities: readonly LocalityOption[];
  readonly pricingConfig: {
    readonly minOrderPaise: number;
    readonly deliveryFeePaise: number;
    readonly freeDeliveryThresholdPaise: number;
    readonly foodTaxBps: number;
    readonly deliveryTaxBps: number;
  };
}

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
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPlacing, setIsPlacing] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const pricingResult = calculateOrderPricing({
    items: items.map((item) => ({
      unitPricePaise: item.unitPricePaise,
      packagingFeePaise: item.packagingFeePaise,
      quantity: item.quantity,
    })),
    deliveryFeePaise: pricingConfig.deliveryFeePaise,
    freeDeliveryThresholdPaise: pricingConfig.freeDeliveryThresholdPaise,
    commissionBps: kitchen.commissionBps,
    foodTaxBps: pricingConfig.foodTaxBps,
    deliveryTaxBps: pricingConfig.deliveryTaxBps,
  });

  function handleSavedAddress(saved: AddressView) {
    setAddresses((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
    setSelectedAddressId(saved.id);
    router.refresh();
  }

  async function handlePlaceOrder() {
    setSubmitError(null);
    if (!selectedAddressId) {
      setSubmitError("Select or add a delivery address before placing your order.");
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }

    setIsPlacing(true);
    try {
      const result = await placeOrderAction({
        addressId: selectedAddressId,
        kitchenId: kitchen.id,
        scheduleId: schedule.id,
        items: items.map((item) => ({
          menuScheduleItemId: item.menuScheduleItemId,
          quantity: item.quantity,
        })),
        idempotencyKey: idempotencyKeyRef.current,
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
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
          Checkout — {kitchen.displayName}
        </h1>
        <p className="text-text-secondary text-sm capitalize">
          {schedule.mealSlot} · {formatIstServiceDate(schedule.serviceDate)} ·{" "}
          {formatIstTimeRange(schedule.deliveryWindowStart, schedule.deliveryWindowEnd)}
        </p>
        <CutoffCountdownBanner cutoffAt={schedule.orderCutoffAt} slotLabel={schedule.mealSlot} />
      </div>

      {submitError ? (
        <div
          role="alert"
          className="border-error/30 bg-error-bg text-error rounded-[var(--card-radius)] border px-4 py-3 text-sm font-medium"
        >
          {submitError}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <section aria-labelledby="checkout-details-heading" className="space-y-4 lg:col-span-2">
          <h2 id="checkout-details-heading" className="sr-only">
            Delivery and dish details
          </h2>

          <CheckoutAddressSection
            kitchenLocalityId={kitchen.localityId}
            kitchenName={kitchen.displayName}
            addresses={addresses}
            selectedAddressId={selectedAddressId}
            canAddAddress={localities.length > 0}
            onSelectAddress={setSelectedAddressId}
            onOpenAddModal={() => setAddressModalOpen(true)}
          />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Items in your order</CardTitle>
            </CardHeader>
            <CardContent className="divide-border-subtle divide-y">
              {items.map((item) => (
                <div
                  key={item.menuScheduleItemId}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <DietaryMark dietaryType={item.dietaryType} showLabel={false} />
                      <p className="text-text-primary text-sm font-semibold">{item.name}</p>
                    </div>
                    <p className="text-text-secondary text-xs">
                      {item.quantity} × {formatInrFromPaise(item.unitPricePaise)} (
                      {item.portionDescription})
                    </p>
                  </div>
                  <MoneyDisplay amountPaise={item.unitPricePaise * item.quantity} size="sm" />
                </div>
              ))}
            </CardContent>
          </Card>
        </section>

        <section aria-labelledby="checkout-summary-heading" className="lg:col-span-1">
          <h2 id="checkout-summary-heading" className="sr-only">
            Pricing breakdown
          </h2>
          <CheckoutSummaryCard
            breakdown={pricingResult.data}
            minOrderPaise={pricingConfig.minOrderPaise}
            freeDeliveryThresholdPaise={pricingConfig.freeDeliveryThresholdPaise}
            canSubmit={addresses.length > 0 && !localityMismatch}
            isSubmitting={isPlacing}
            onSubmit={() => {
              void handlePlaceOrder();
            }}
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
