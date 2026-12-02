// src/features/checkout/checkout-address-section.tsx
// Single-row selected delivery address card opening CheckoutAddressSheet for 1-tap switching.
"use client";

import { MapPin, Plus } from "lucide-react";
import { useState } from "react";

import { Badge, Button } from "@/components/ui";
import { CheckoutAddressSheet } from "@/features/checkout/checkout-address-sheet";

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
 * Renders a compact 1-row selected delivery address summary card (`Delivering to <Label>` + `Change`
 * sheet trigger) or a clean single prompt card when the customer has 0 saved addresses.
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
  const [sheetOpen, setSheetOpen] = useState(false);

  if (addresses.length === 0) {
    return (
      <section
        aria-label="Delivery address"
        className="border-border-subtle bg-surface flex flex-wrap items-center justify-between gap-3 rounded-[var(--card-radius)] border px-3.5 py-3 shadow-[var(--shadow-xs)] sm:px-4"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <MapPin aria-hidden="true" className="text-primary size-4 shrink-0" />
          <p className="text-text-primary text-sm font-medium">
            Add a delivery address to place your order
          </p>
        </div>
        <Button type="button" size="md" disabled={!canAddAddress} onClick={onOpenAddModal}>
          <Plus aria-hidden="true" className="size-4" />
          <span>Add address</span>
        </Button>
      </section>
    );
  }

  const selectedAddress = addresses.find((addr) => addr.id === selectedAddressId) ?? addresses[0];
  if (!selectedAddress) {
    return null;
  }

  const localityMismatch = selectedAddress.localityId !== kitchenLocalityId;

  return (
    <section
      aria-label="Selected delivery address"
      className="border-border-subtle bg-surface rounded-[var(--card-radius)] border px-3.5 py-2.5 shadow-[var(--shadow-xs)] sm:px-4 sm:py-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <MapPin aria-hidden="true" className="text-primary size-4 shrink-0" />
            <p className="text-text-primary truncate text-sm font-semibold">
              Delivering to {selectedAddress.label}
            </p>
            {localityMismatch ? <Badge variant="warning">Different locality</Badge> : null}
          </div>
          <p className="text-text-secondary truncate pl-5.5 text-xs">
            {selectedAddress.line1}, {selectedAddress.landmark} · {selectedAddress.pincode}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="md"
          preventDoubleClick={false}
          onClick={() => setSheetOpen(true)}
          className="h-11 min-h-[var(--control-hit-size)] shrink-0 px-3.5 text-xs font-semibold"
        >
          Change
        </Button>
      </div>

      {localityMismatch ? (
        <p role="alert" className="text-warning mt-1.5 pl-5.5 text-xs font-medium">
          The selected address belongs to a different service locality than {kitchenName}.
        </p>
      ) : null}

      {sheetOpen ? (
        <CheckoutAddressSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          kitchenLocalityId={kitchenLocalityId}
          addresses={addresses}
          selectedAddressId={selectedAddress.id}
          canAddAddress={canAddAddress}
          onSelectAddress={onSelectAddress}
          onOpenAddModal={onOpenAddModal}
        />
      ) : null}
    </section>
  );
}
