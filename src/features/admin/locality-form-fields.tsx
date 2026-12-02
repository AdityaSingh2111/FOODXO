// src/features/admin/locality-form-fields.tsx
// Reusable field grid for creating and editing admin service localities.
"use client";

import { Input, Switch } from "@/components/ui";

export interface LocalityFormFieldsState {
  readonly name: string;
  readonly slug: string;
  readonly city: string;
  readonly stateName: string;
  readonly pincodesText: string;
  readonly isActive: boolean;
}

export type LocalityFieldKey = "name" | "slug" | "city" | "stateName" | "pincodes";

export interface LocalityFormFieldsProps {
  readonly fields: LocalityFormFieldsState;
  readonly fieldErrors: Partial<Record<LocalityFieldKey, string>>;
  readonly onNameChange: (name: string) => void;
  readonly onSlugChange: (slug: string) => void;
  readonly onCityChange: (city: string) => void;
  readonly onStateNameChange: (stateName: string) => void;
  readonly onPincodesTextChange: (pincodesText: string) => void;
  readonly onIsActiveChange: (isActive: boolean) => void;
}

function FieldErrorText({
  id,
  message,
}: {
  readonly id: string;
  readonly message?: string | undefined;
}) {
  if (!message) return null;
  return (
    <p id={id} className="text-error text-xs font-medium">
      {message}
    </p>
  );
}

/**
 * Renders validated inputs for locality name, URL slug, city/state, PIN codes, and active toggle.
 */
export function LocalityFormFields({
  fields,
  fieldErrors,
  onNameChange,
  onSlugChange,
  onCityChange,
  onStateNameChange,
  onPincodesTextChange,
  onIsActiveChange,
}: LocalityFormFieldsProps) {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="locality-name" className="text-text-primary block text-sm font-medium">
            Locality name
          </label>
          <Input
            id="locality-name"
            value={fields.name}
            onChange={(e) => onNameChange(e.target.value)}
            error={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? "locality-name-err" : undefined}
            placeholder="e.g. Sagarpur"
            required
          />
          <FieldErrorText id="locality-name-err" message={fieldErrors.name} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="locality-slug" className="text-text-primary block text-sm font-medium">
            URL slug
          </label>
          <Input
            id="locality-slug"
            value={fields.slug}
            onChange={(e) => onSlugChange(e.target.value)}
            error={Boolean(fieldErrors.slug)}
            aria-describedby={fieldErrors.slug ? "locality-slug-err" : "locality-slug-help"}
            placeholder="e.g. sagarpur"
            className="font-mono text-sm"
            required
          />
          {fieldErrors.slug ? (
            <FieldErrorText id="locality-slug-err" message={fieldErrors.slug} />
          ) : (
            <p id="locality-slug-help" className="text-text-tertiary text-xs">
              Used in filters such as ?locality={fields.slug || "sagarpur"}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="locality-city" className="text-text-primary block text-sm font-medium">
            City
          </label>
          <Input
            id="locality-city"
            value={fields.city}
            onChange={(e) => onCityChange(e.target.value)}
            error={Boolean(fieldErrors.city)}
            aria-describedby={fieldErrors.city ? "locality-city-err" : undefined}
            placeholder="e.g. New Delhi"
            required
          />
          <FieldErrorText id="locality-city-err" message={fieldErrors.city} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="locality-state" className="text-text-primary block text-sm font-medium">
            State
          </label>
          <Input
            id="locality-state"
            value={fields.stateName}
            onChange={(e) => onStateNameChange(e.target.value)}
            error={Boolean(fieldErrors.stateName)}
            aria-describedby={fieldErrors.stateName ? "locality-state-err" : undefined}
            placeholder="e.g. Delhi"
          />
          <FieldErrorText id="locality-state-err" message={fieldErrors.stateName} />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="locality-pincodes" className="text-text-primary block text-sm font-medium">
          Served PIN codes
        </label>
        <Input
          id="locality-pincodes"
          value={fields.pincodesText}
          onChange={(e) => onPincodesTextChange(e.target.value)}
          error={Boolean(fieldErrors.pincodes)}
          aria-describedby={
            fieldErrors.pincodes ? "locality-pincodes-err" : "locality-pincodes-help"
          }
          placeholder="e.g. 110046 or 110075, 110078"
          className="font-mono text-sm"
          required
        />
        {fieldErrors.pincodes ? (
          <FieldErrorText id="locality-pincodes-err" message={fieldErrors.pincodes} />
        ) : (
          <p id="locality-pincodes-help" className="text-text-tertiary text-xs">
            Separate multiple 6-digit Indian PIN codes with commas or spaces.
          </p>
        )}
      </div>

      <div className="border-border-subtle bg-surface-muted/50 flex items-center justify-between gap-3 rounded-[var(--radius-md)] border px-3.5 py-2.5">
        <div className="space-y-0.5">
          <label
            htmlFor="locality-active-switch"
            className="text-text-primary block text-sm font-medium"
          >
            Active service zone
          </label>
          <p className="text-text-secondary text-xs">
            Active zones appear in customer discovery, addresses, and chef onboarding.
          </p>
        </div>
        <Switch
          id="locality-active-switch"
          checked={fields.isActive}
          onCheckedChange={onIsActiveChange}
        />
      </div>
    </>
  );
}
