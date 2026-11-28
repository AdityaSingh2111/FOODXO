// src/features/identity/address-fields.tsx
// Accessible input field rows for creating or editing a customer delivery address.
"use client";

import {
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui";

export interface LocalityOption {
  readonly id: string;
  readonly name: string;
  readonly city: string;
}

export interface AddressFormFields {
  label: string;
  recipientName: string;
  recipientPhone: string;
  line1: string;
  line2: string;
  landmark: string;
  pincode: string;
  localityId: string;
}

export interface AddressFieldsGridProps {
  readonly fields: AddressFormFields;
  readonly errors: Partial<Record<keyof AddressFormFields, string>>;
  readonly localities: readonly LocalityOption[];
  readonly onChangeField: <K extends keyof AddressFormFields>(
    key: K,
    value: AddressFormFields[K]
  ) => void;
}

/**
 * Renders accessible labelled address fields with inline validation errors.
 */
export function AddressFieldsGrid({
  fields,
  errors,
  localities,
  onChangeField,
}: AddressFieldsGridProps) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="addr-label" className="text-text-primary block text-sm font-medium">
            Address label
          </label>
          <Input
            id="addr-label"
            value={fields.label}
            onChange={(e) => onChangeField("label", e.target.value)}
            error={Boolean(errors.label)}
            placeholder="Home / Office"
          />
          {errors.label ? (
            <p role="alert" className="text-error text-xs font-medium">
              {errors.label}
            </p>
          ) : null}
        </div>

        <div className="space-y-1">
          <label id="addr-locality-label" className="text-text-primary block text-sm font-medium">
            Service locality
          </label>
          <Select
            value={fields.localityId}
            onValueChange={(val) => onChangeField("localityId", val)}
          >
            <SelectTrigger aria-labelledby="addr-locality-label" error={Boolean(errors.localityId)}>
              <SelectValue placeholder="Choose locality" />
            </SelectTrigger>
            <SelectContent>
              {localities.map((loc) => (
                <SelectItem key={loc.id} value={loc.id}>
                  {loc.name} ({loc.city})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.localityId ? (
            <p role="alert" className="text-error text-xs font-medium">
              {errors.localityId}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="addr-recipient" className="text-text-primary block text-sm font-medium">
            Recipient name
          </label>
          <Input
            id="addr-recipient"
            value={fields.recipientName}
            onChange={(e) => onChangeField("recipientName", e.target.value)}
            error={Boolean(errors.recipientName)}
          />
          {errors.recipientName ? (
            <p role="alert" className="text-error text-xs font-medium">
              {errors.recipientName}
            </p>
          ) : null}
        </div>

        <div className="space-y-1">
          <label htmlFor="addr-phone" className="text-text-primary block text-sm font-medium">
            Recipient phone (+91)
          </label>
          <Input
            id="addr-phone"
            inputMode="tel"
            value={fields.recipientPhone}
            onChange={(e) => onChangeField("recipientPhone", e.target.value)}
            error={Boolean(errors.recipientPhone)}
            placeholder="+919876543210"
          />
          {errors.recipientPhone ? (
            <p role="alert" className="text-error text-xs font-medium">
              {errors.recipientPhone}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="addr-line1" className="text-text-primary block text-sm font-medium">
          House / Flat / Street
        </label>
        <Input
          id="addr-line1"
          value={fields.line1}
          onChange={(e) => onChangeField("line1", e.target.value)}
          error={Boolean(errors.line1)}
        />
        {errors.line1 ? (
          <p role="alert" className="text-error text-xs font-medium">
            {errors.line1}
          </p>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="addr-landmark" className="text-text-primary block text-sm font-medium">
            Landmark
          </label>
          <Input
            id="addr-landmark"
            value={fields.landmark}
            onChange={(e) => onChangeField("landmark", e.target.value)}
            error={Boolean(errors.landmark)}
          />
          {errors.landmark ? (
            <p role="alert" className="text-error text-xs font-medium">
              {errors.landmark}
            </p>
          ) : null}
        </div>

        <div className="space-y-1">
          <label htmlFor="addr-pincode" className="text-text-primary block text-sm font-medium">
            Pincode
          </label>
          <Input
            id="addr-pincode"
            inputMode="numeric"
            maxLength={6}
            value={fields.pincode}
            onChange={(e) =>
              onChangeField("pincode", e.target.value.replace(/\D/g, "").slice(0, 6))
            }
            error={Boolean(errors.pincode)}
            placeholder="110060"
          />
          {errors.pincode ? (
            <p role="alert" className="text-error text-xs font-medium">
              {errors.pincode}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
