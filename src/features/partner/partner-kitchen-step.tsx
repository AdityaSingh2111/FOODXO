// src/features/partner/partner-kitchen-step.tsx
// Step 1 form fields, Pure Veg vs Mixed kitchen selector, and Leaflet pin-drop map for onboarding.
"use client";

import { Leaf, UtensilsCrossed } from "lucide-react";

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
import { cn } from "@/lib/utils/cn";

import type { PartnerKitchenFieldErrors } from "./partner-wizard-helpers";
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
  readonly localities: readonly PartnerLocalityOption[];
  readonly fieldErrors?: PartnerKitchenFieldErrors | undefined;
  readonly onKitchenNameChange: (val: string) => void;
  readonly onLocalityIdChange: (val: string) => void;
  readonly onAddressLineChange: (val: string) => void;
  readonly onCoordinatesChange: (coords: { lat: number; lng: number }) => void;
  readonly onRadiusKmChange: (val: string) => void;
  readonly onFssaiChange: (val: string) => void;
  readonly onCuisineChange: (val: string) => void;
  readonly onIsPureVegChange: (val: boolean) => void;
}

/** Step 1 fields capturing kitchen metadata, Pure Veg classification, 14-digit FSSAI, and assisted pin location. */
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
}: PartnerKitchenStepProps) {
  const selectedLocality = localities.find((loc) => loc.id === localityId);
  const localityLabel = selectedLocality
    ? `${selectedLocality.name}, ${selectedLocality.city}`
    : undefined;

  const radioBtnClass = (active: boolean, activeStyle: string) =>
    cn(
      "focus-visible:outline-focus-ring flex min-h-[var(--control-hit-size)] cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
      active
        ? activeStyle
        : "border-border-subtle bg-surface text-text-primary hover:bg-surface-muted"
    );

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

      <div className="space-y-2">
        <span id="partner-diet-mode-label" className="text-text-primary block text-sm font-medium">
          Kitchen dietary classification
        </span>
        <div
          role="radiogroup"
          aria-labelledby="partner-diet-mode-label"
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
        >
          <button
            type="button"
            role="radio"
            aria-checked={isPureVeg}
            onClick={() => onIsPureVegChange(true)}
            className={radioBtnClass(
              isPureVeg,
              "border-success bg-success-bg text-success font-semibold"
            )}
          >
            <Leaf aria-hidden="true" className="size-4 shrink-0" />
            <span>100% Pure Veg Kitchen</span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={!isPureVeg}
            onClick={() => onIsPureVegChange(false)}
            className={radioBtnClass(
              !isPureVeg,
              "border-primary bg-primary-subtle text-primary font-semibold"
            )}
          >
            <UtensilsCrossed aria-hidden="true" className="size-4 shrink-0" />
            <span>Mixed (Veg &amp; Non-Veg)</span>
          </button>
        </div>
        <p className="text-text-secondary text-xs">
          Only 100% Pure Veg kitchens appear when customers turn on Pure Veg Mode.
        </p>
      </div>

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

      <PartnerLocationPin
        latitude={latitude}
        longitude={longitude}
        selectedLocalityLabel={localityLabel}
        onCoordinatesChange={onCoordinatesChange}
      />
    </div>
  );
}
