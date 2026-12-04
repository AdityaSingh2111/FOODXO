// src/features/checkout/checkout-types.ts
// Shared TypeScript interfaces for the customer checkout client flow.

import type { AddressView, LocalityOption } from "@/features/identity/address-form-modal";
import type { WalletBalanceSummary } from "@/lib/domain/wallet.types";
import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface CheckoutLineItemView {
  readonly menuScheduleItemId: string;
  readonly name: string;
  readonly portionDescription: string;
  readonly dietaryType: DietaryType;
  readonly unitPricePaise: number;
  readonly packagingFeePaise: number;
  readonly quantity: number;
  readonly maxAllowed?: number | undefined;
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
  readonly paymentAvailability?: {
    readonly razorpayAvailable: boolean;
    readonly manualUpiAvailable: boolean;
  };
  readonly walletBalance?: WalletBalanceSummary | null | undefined;
}
