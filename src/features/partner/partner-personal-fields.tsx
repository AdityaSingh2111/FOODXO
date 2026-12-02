// src/features/partner/partner-personal-fields.tsx
// Private chef identity fields (Legal Name, Gender, 18+ DOB, Private Mobile) captured securely on Step 1.
"use client";

import { Lock } from "lucide-react";

import { Input } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { cn } from "@/lib/utils/cn";
import { CHEF_GENDERS, CHEF_GENDER_LABELS, getChefDobBounds } from "@/lib/validation";

import type {
  PartnerPersonalDetailsValue,
  PartnerStep1FieldErrors,
} from "./partner-wizard-helpers";

export type PartnerPersonalFieldKey = keyof PartnerPersonalDetailsValue;

export interface PartnerPersonalFieldsProps {
  readonly values: PartnerPersonalDetailsValue;
  readonly fieldErrors?: PartnerStep1FieldErrors | undefined;
  readonly onChange: (field: PartnerPersonalFieldKey, value: string) => void;
}

/** Private chef identity fields used solely for Govt ID matching and internal operations support. */
export function PartnerPersonalFields({
  values,
  fieldErrors,
  onChange,
}: PartnerPersonalFieldsProps) {
  const { minDobIso, maxDobIso } = getChefDobBounds();

  const renderFieldError = (id: string, msg?: string) =>
    msg ? (
      <p id={id} role="alert" className="text-error text-xs font-medium">
        {msg}
      </p>
    ) : null;

  return (
    <section
      aria-labelledby="partner-personal-details-heading"
      className="border-border-subtle bg-surface-muted/60 space-y-3.5 rounded-[var(--radius-md)] border p-4"
    >
      <div className="space-y-1">
        <h2
          id="partner-personal-details-heading"
          className="text-text-primary flex items-center gap-2 text-sm font-semibold sm:text-base"
        >
          <Lock aria-hidden="true" className="text-primary size-4 shrink-0" />
          <span>Chef Personal Details (Private — Never Shown Publicly)</span>
        </h2>
        <p className="text-text-secondary text-xs leading-relaxed">
          Used only to match your Govt ID for the {brandConfig.name} Verified Chef badge and
          internal ops support. Never shared with customers.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="partner-legal-full-name"
            className="text-text-primary text-sm font-medium"
          >
            Full Legal Name (as on Govt ID)
          </label>
          <Input
            id="partner-legal-full-name"
            autoComplete="name"
            value={values.legalFullName}
            onChange={(e) => onChange("legalFullName", e.target.value)}
            error={Boolean(fieldErrors?.legalFullName)}
            aria-describedby={
              fieldErrors?.legalFullName ? "partner-legal-full-name-err" : undefined
            }
            placeholder="e.g. Sunita Devi Sharma"
            required
          />
          {renderFieldError("partner-legal-full-name-err", fieldErrors?.legalFullName)}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="partner-gender" className="text-text-primary text-sm font-medium">
            Gender
          </label>
          <select
            id="partner-gender"
            value={values.gender}
            onChange={(e) => onChange("gender", e.target.value)}
            aria-invalid={fieldErrors?.gender ? true : undefined}
            aria-describedby={fieldErrors?.gender ? "partner-gender-err" : undefined}
            className={cn(
              "text-text-primary flex min-h-[var(--input-height)] w-full rounded-[var(--input-radius)] border bg-[var(--input-bg)] px-3 py-2 font-sans text-base sm:text-sm",
              "transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
              "focus-visible:outline-2 focus-visible:outline-offset-2",
              fieldErrors?.gender
                ? "focus-visible:outline-error border-[var(--input-border-error)]"
                : "focus-visible:outline-focus-ring border-[var(--input-border)]"
            )}
            required
          >
            <option value="">Select gender</option>
            {CHEF_GENDERS.map((opt) => (
              <option key={opt} value={opt}>
                {CHEF_GENDER_LABELS[opt]}
              </option>
            ))}
          </select>
          {renderFieldError("partner-gender-err", fieldErrors?.gender)}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="partner-dob" className="text-text-primary text-sm font-medium">
            Date of Birth
          </label>
          <Input
            id="partner-dob"
            type="date"
            autoComplete="bday"
            min={minDobIso}
            max={maxDobIso}
            value={values.dateOfBirth}
            onChange={(e) => onChange("dateOfBirth", e.target.value)}
            error={Boolean(fieldErrors?.dateOfBirth)}
            aria-describedby={fieldErrors?.dateOfBirth ? "partner-dob-err" : "partner-dob-hint"}
            required
          />
          {fieldErrors?.dateOfBirth ? (
            renderFieldError("partner-dob-err", fieldErrors.dateOfBirth)
          ) : (
            <p id="partner-dob-hint" className="text-text-secondary text-xs">
              Must be at least 18 years old.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="partner-private-phone" className="text-text-primary text-sm font-medium">
            Private Mobile Number
          </label>
          <Input
            id="partner-private-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={values.privatePhone}
            onChange={(e) => onChange("privatePhone", e.target.value)}
            error={Boolean(fieldErrors?.privatePhone)}
            aria-describedby={fieldErrors?.privatePhone ? "partner-private-phone-err" : undefined}
            placeholder="10-digit mobile number"
            required
          />
          {renderFieldError("partner-private-phone-err", fieldErrors?.privatePhone)}
        </div>
      </div>
    </section>
  );
}
