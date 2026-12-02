// src/features/checkout/checkout-address-sheet.tsx
// Responsive BottomSheet / Dialog listing all saved addresses with radio selection, quick-add, and Manage link.
"use client";

import { Plus } from "lucide-react";
import Link from "next/link";

import { Badge, Button, ResponsiveModal } from "@/components/ui";
import { routes } from "@/config/routes";

import type { AddressView } from "@/features/identity/address-form-modal";

export interface CheckoutAddressSheetProps {
  /** Controlled open state. */
  readonly open: boolean;
  /** Callback to open/close sheet. */
  readonly onOpenChange: (open: boolean) => void;
  /** Kitchen locality ID used to flag out-of-area addresses. */
  readonly kitchenLocalityId: string;
  /** Saved delivery addresses for this customer. */
  readonly addresses: readonly AddressView[];
  /** Currently active checkout address ID. */
  readonly selectedAddressId: string;
  /** True when active service localities exist to add a new address. */
  readonly canAddAddress: boolean;
  /** Updates checkout `selectedAddressId` (and caller rotates idempotency key). */
  readonly onSelectAddress: (addressId: string) => void;
  /** Opens the add-address modal after dismissing the selector sheet. */
  readonly onOpenAddModal: () => void;
}

/**
 * Displays saved checkout addresses inside `ResponsiveModal` (`BottomSheet` below `640px`,
 * `Dialog` at `640px+`) so users switch or add addresses without crowding the checkout fold.
 */
export function CheckoutAddressSheet({
  open,
  onOpenChange,
  kitchenLocalityId,
  addresses,
  selectedAddressId,
  canAddAddress,
  onSelectAddress,
  onOpenAddModal,
}: CheckoutAddressSheetProps) {
  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title="Choose delivery address"
      description="Select a saved address in the kitchen's service locality or add a new one."
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="md"
            disabled={!canAddAddress}
            onClick={() => {
              onOpenChange(false);
              onOpenAddModal();
            }}
          >
            <Plus aria-hidden="true" className="size-4" />
            <span>Add new address</span>
          </Button>
          <Button asChild variant="ghost" size="md">
            <Link href={routes.customer.addresses}>Manage saved addresses</Link>
          </Button>
        </div>
      }
    >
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
              onClick={() => {
                onSelectAddress(address.id);
                onOpenChange(false);
              }}
              className={`focus-visible:outline-focus-ring flex min-h-[var(--control-hit-size)] w-full flex-col gap-1 rounded-[var(--radius-lg)] border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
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
                {address.line1}, {address.landmark} · {address.pincode} ({address.recipientPhone})
              </span>
            </button>
          );
        })}
      </div>
    </ResponsiveModal>
  );
}
