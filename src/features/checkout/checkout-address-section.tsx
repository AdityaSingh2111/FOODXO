// src/features/checkout/checkout-address-section.tsx
// Delivery address radio selector and quick-add trigger for customer checkout.
"use client";

import { MapPin, Plus } from "lucide-react";
import Link from "next/link";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";
import { routes } from "@/config/routes";

import type { AddressView } from "@/features/identity/address-form-modal";

export interface CheckoutAddressSectionProps {
  readonly kitchenLocalityId: string;
  readonly kitchenName: string;
  readonly addresses: readonly AddressView[];
  readonly selectedAddressId: string;
  readonly canAddAddress: boolean;
  readonly onSelectAddress: (addressId: string) => void;
  readonly onOpenAddModal: () => void;
}

/**
 * Renders customer delivery address selection with locality mismatch warnings and quick-add CTA.
 */
export function CheckoutAddressSection({
  kitchenLocalityId,
  kitchenName,
  addresses,
  selectedAddressId,
  canAddAddress,
  onSelectAddress,
  onOpenAddModal,
}: CheckoutAddressSectionProps) {
  const selectedAddress = addresses.find((addr) => addr.id === selectedAddressId) ?? null;
  const localityMismatch =
    selectedAddress !== null && selectedAddress.localityId !== kitchenLocalityId;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base">Delivery address</CardTitle>
          <CardDescription>Choose a saved address in the kitchen&apos;s locality.</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={onOpenAddModal}
            disabled={!canAddAddress}
          >
            <Plus aria-hidden="true" className="size-4" />
            <span>Add address</span>
          </Button>
          <Button asChild variant="ghost" size="md">
            <Link href={routes.customer.addresses}>Manage</Link>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {addresses.length === 0 ? (
          <EmptyState
            icon={<MapPin className="size-5" />}
            title="No delivery address found"
            description="Add a delivery address to proceed with checkout."
            action={
              <Button type="button" size="md" onClick={onOpenAddModal}>
                Add delivery address
              </Button>
            }
          />
        ) : (
          <div role="radiogroup" aria-label="Select delivery address" className="space-y-2">
            {addresses.map((address) => {
              const selected = address.id === selectedAddressId;
              const outsideArea = address.localityId !== kitchenLocalityId;
              return (
                <button
                  key={address.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onSelectAddress(address.id)}
                  className={`flex min-h-[var(--btn-height-lg)] w-full flex-col gap-1 rounded-[var(--radius-lg)] border p-3 text-left transition-colors ${
                    selected
                      ? "border-primary bg-primary-subtle"
                      : "border-border-subtle bg-bg hover:bg-surface"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-text-primary text-sm font-semibold">
                      {address.label} · {address.recipientName}
                    </span>
                    {outsideArea ? <Badge variant="warning">Different locality</Badge> : null}
                  </div>
                  <span className="text-text-secondary text-xs">
                    {address.line1}, {address.landmark} · {address.pincode} (
                    {address.recipientPhone})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {localityMismatch ? (
          <p role="alert" className="text-warning text-xs font-medium">
            The selected address belongs to a different service locality than {kitchenName}.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
