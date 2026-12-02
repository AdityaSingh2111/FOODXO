// src/features/partner/partner-kitchen-step.tsx
// Step 1 form fields, Pure Veg vs Mixed selector, private chef personal details, and Leaflet pin-drop map.
"use client";

import {
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@/components/ui";
import { PartnerLocationPin } from "@/features/partner/partner-location-pin";

import { PartnerDietSelector } from "./partner-diet-selector";
import { PartnerPersonalFields } from "./partner-personal-fields";

import type { PartnerPersonalFieldKey } from "./partner-personal-fields";
import type {
  PartnerPersonalDetailsValue,
  PartnerStep1FieldErrors,
} from "./partner-wizard-helpers";
import type { PartnerLocalityOption } from "./types";

export interface PartnerKitchenStepProps {
  readonly kitchenName: string;
  readonly localityId: string;
  readonly addressLine: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusKm: string;
  readonly fssaiNumber: string;
  readonly cuisineSummary: string;
  readonly isPureVeg: boolean;
  readonly personalDetails?: PartnerPersonalDetailsValue | undefined;
  readonly localities: readonly PartnerLocalityOption[];
  readonly fieldErrors?: PartnerStep1FieldErrors | undefined;
  readonly onKitchenNameChange: (val: string) => void;
  readonly onLocalityIdChange: (val: string) => void;
  readonly onAddressLineChange: (val: string) => void;
  readonly onCoordinatesChange: (coords: { lat: number; lng: number }) => void;
  readonly onRadiusKmChange: (val: string) => void;
  readonly onFssaiChange: (val: string) => void;
  readonly onCuisineChange: (val: string) => void;
  readonly onIsPureVegChange: (val: boolean) => void;
  readonly onPersonalDetailChange?:
    ((field: PartnerPersonalFieldKey, val: string) => void) | undefined;
}

const EMPTY_PERSONAL_DETAILS: PartnerPersonalDetailsValue = {
  legalFullName: "",
  gender: "",
  dateOfBirth: "",
  privatePhone: "",
};

/** Step 1 fields capturing kitchen metadata, Pure Veg classification, private PII, and pin location. */
export function PartnerKitchenStep({
  kitchenName,
  localityId,
  addressLine,
  latitude,
  longitude,
  radiusKm,
  fssaiNumber,
  cuisineSummary,
  isPureVeg,
  personalDetails = EMPTY_PERSONAL_DETAILS,
  localities,
  fieldErrors,
  onKitchenNameChange,
  onLocalityIdChange,
  onAddressLineChange,
  onCoordinatesChange,
  onRadiusKmChange,
  onFssaiChange,
  onCuisineChange,
  onIsPureVegChange,
  onPersonalDetailChange = () => {},
}: PartnerKitchenStepProps) {
  const selectedLocality = localities.find((loc) => loc.id === localityId);
  const localityLabel = selectedLocality
    ? `${selectedLocality.name}, ${selectedLocality.city}`
    : undefined;

  const renderFieldError = (id: string, msg?: string) =>
    msg ? (
      <p id={id} role="alert" className="text-error text-xs font-medium">
        {msg}
      </p>
    ) : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="partner-kitchen-name" className="text-text-primary text-sm font-medium">
            Kitchen name
          </label>
          <Input
            id="partner-kitchen-name"
            value={kitchenName}
            onChange={(e) => onKitchenNameChange(e.target.value)}
            error={Boolean(fieldErrors?.kitchenName)}
            aria-describedby={fieldErrors?.kitchenName ? "partner-kitchen-name-err" : undefined}
            placeholder="e.g. Sunita Homestyle Rasoi"
            required
          />
          {renderFieldError("partner-kitchen-name-err", fieldErrors?.kitchenName)}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="partner-fssai" className="text-text-primary text-sm font-medium">
            14-digit FSSAI registration number
          </label>
          <Input
            id="partner-fssai"
            inputMode="numeric"
            maxLength={14}
            value={fssaiNumber}
            onChange={(e) => onFssaiChange(e.target.value.replace(/\D/g, "").slice(0, 14))}
            error={Boolean(fieldErrors?.fssaiNumber)}
            aria-describedby={fieldErrors?.fssaiNumber ? "partner-fssai-err" : undefined}
            placeholder="e.g. 13326011000421"
            required
          />
          {renderFieldError("partner-fssai-err", fieldErrors?.fssaiNumber)}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="partner-locality" className="text-text-primary text-sm font-medium">
            Service locality
          </label>
          <Select value={localityId} onValueChange={onLocalityIdChange}>
            <SelectTrigger id="partner-locality" aria-label="Service locality">
              <SelectValue placeholder="Choose a locality" />
            </SelectTrigger>
            <SelectContent>
              {localities.map((loc) => (
                <SelectItem key={loc.id} value={loc.id}>
                  {loc.name} · {loc.city}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {renderFieldError("partner-locality-err", fieldErrors?.localityId)}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="partner-radius" className="text-text-primary text-sm font-medium">
            Delivery radius (km)
          </label>
          <Select value={radiusKm} onValueChange={onRadiusKmChange}>
            <SelectTrigger id="partner-radius" aria-label="Delivery radius">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["2", "3", "5", "8", "10"].map((km) => (
                <SelectItem key={km} value={km}>
                  Within {km} km
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <PartnerDietSelector isPureVeg={isPureVeg} onChange={onIsPureVegChange} />

      <div className="space-y-1.5">
        <label htmlFor="partner-address" className="text-text-primary text-sm font-medium">
          Kitchen street address
        </label>
        <Input
          id="partner-address"
          value={addressLine}
          onChange={(e) => onAddressLineChange(e.target.value)}
          error={Boolean(fieldErrors?.addressLine)}
          aria-describedby={fieldErrors?.addressLine ? "partner-address-err" : undefined}
          placeholder="House/Flat no, Street, Landmark"
          required
        />
        {renderFieldError("partner-address-err", fieldErrors?.addressLine)}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="partner-cuisine" className="text-text-primary text-sm font-medium">
          Specialty cuisine &amp; daily menu summary
        </label>
        <Textarea
          id="partner-cuisine"
          rows={2}
          value={cuisineSummary}
          onChange={(e) => onCuisineChange(e.target.value)}
          error={Boolean(fieldErrors?.cuisineSummary)}
          aria-describedby={fieldErrors?.cuisineSummary ? "partner-cuisine-err" : undefined}
          placeholder="Fresh vegetarian homestyle thalis, rotis, dal, and seasonal sabzis."
          required
        />
        {renderFieldError("partner-cuisine-err", fieldErrors?.cuisineSummary)}
      </div>

      <PartnerPersonalFields
        values={personalDetails}
        fieldErrors={fieldErrors}
        onChange={onPersonalDetailChange}
      />

      <PartnerLocationPin
        latitude={latitude}
        longitude={longitude}
        selectedLocalityLabel={localityLabel}
        onCoordinatesChange={onCoordinatesChange}
      />
    </div>
  );
}
