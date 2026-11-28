// src/features/identity/address-form-modal.tsx
// Accessible adaptive address form modal shared by /addresses and /checkout.
"use client";

import { useState } from "react";

import { Button, ResponsiveModal, toast } from "@/components/ui";
import { AddressFieldsGrid } from "@/features/identity/address-fields";
import { addressInputSchema, normalizeIndianPhone } from "@/lib/validation";
import { createAddressAction, updateAddressAction } from "@/server/actions/identity.actions";

import type { AddressFormFields, LocalityOption } from "@/features/identity/address-fields";

export type { LocalityOption };

export interface AddressView {
  readonly id: string;
  readonly localityId: string;
  readonly label: string;
  readonly recipientName: string;
  readonly recipientPhone: string;
  readonly line1: string;
  readonly line2: string | null;
  readonly landmark: string;
  readonly pincode: string;
}

export interface AddressFormModalProps {
  /** Controlled modal visibility. */
  open: boolean;
  /** Open state updater. */
  onOpenChange: (open: boolean) => void;
  /** Active localities selectable for delivery. */
  localities: readonly LocalityOption[];
  /** Present when editing an existing saved address. */
  initialAddress?: AddressView | null | undefined;
  /** Optional locality pre-selected when adding an address from checkout. */
  defaultLocalityId?: string | undefined;
  /** Invoked with the persisted address record upon success. */
  onSaved: (saved: AddressView) => void;
}

function buildInitialState(
  initialAddress: AddressView | null | undefined,
  localities: readonly LocalityOption[],
  defaultLocalityId?: string
): AddressFormFields {
  return {
    label: initialAddress?.label ?? "Home",
    recipientName: initialAddress?.recipientName ?? "",
    recipientPhone: initialAddress?.recipientPhone ?? "",
    line1: initialAddress?.line1 ?? "",
    line2: initialAddress?.line2 ?? "",
    landmark: initialAddress?.landmark ?? "",
    pincode: initialAddress?.pincode ?? "",
    localityId: initialAddress?.localityId ?? defaultLocalityId ?? localities[0]?.id ?? "",
  };
}

/**
 * Renders create/edit address fields inside `ResponsiveModal` with Zod validation,
 * `+91` mobile normalization, and structured server feedback.
 */
export function AddressFormModal({
  open,
  onOpenChange,
  localities,
  initialAddress,
  defaultLocalityId,
  onSaved,
}: AddressFormModalProps) {
  const isEditing = Boolean(initialAddress);
  const [fields, setFields] = useState<AddressFormFields>(() =>
    buildInitialState(initialAddress, localities, defaultLocalityId)
  );
  const [errors, setErrors] = useState<Partial<Record<keyof AddressFormFields, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  function setField<K extends keyof AddressFormFields>(key: K, value: AddressFormFields[K]) {
    setFields((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const payload = {
      label: fields.label,
      recipientName: fields.recipientName,
      recipientPhone: normalizeIndianPhone(fields.recipientPhone),
      line1: fields.line1,
      ...(fields.line2.trim() ? { line2: fields.line2 } : {}),
      landmark: fields.landmark,
      pincode: fields.pincode,
      localityId: fields.localityId,
    };

    const parsed = addressInputSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: Partial<Record<keyof AddressFormFields, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof AddressFormFields | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setIsSaving(true);

    try {
      const result = initialAddress
        ? await updateAddressAction(initialAddress.id, parsed.data)
        : await createAddressAction(parsed.data);

      if (!result.ok) {
        setFormError(result.error.message);
        toast.error(result.error.message);
        return;
      }

      toast.success(isEditing ? "Address updated." : "Address saved.");
      onSaved({
        id: result.data.id,
        localityId: result.data.locality_id,
        label: result.data.label,
        recipientName: result.data.recipient_name,
        recipientPhone: result.data.recipient_phone,
        line1: result.data.line1,
        line2: result.data.line2,
        landmark: result.data.landmark,
        pincode: result.data.pincode,
      });
      onOpenChange(false);
    } catch {
      const message = "Unable to save delivery address right now.";
      setFormError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title={isEditing ? "Edit delivery address" : "Add delivery address"}
      description="Provide an active locality, reachable +91 mobile number, and clear landmark."
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {formError ? (
          <div
            role="alert"
            className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2 text-sm font-medium"
          >
            {formError}
          </div>
        ) : null}

        <AddressFieldsGrid
          fields={fields}
          errors={errors}
          localities={localities}
          onChangeField={setField}
        />

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="outline" size="md" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" size="md" isLoading={isSaving}>
            {isSaving ? "Saving..." : isEditing ? "Save changes" : "Save address"}
          </Button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
