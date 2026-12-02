// src/lib/validation/locality.schema.ts
// Client-safe Zod validation schemas and normalisation helpers for admin service localities.
import { z } from "zod";

import { indianPincodeSchema, slugSchema, uuidSchema } from "@/lib/validation/common.schema";

export interface AdminLocalityView {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly city: string;
  readonly stateName: string;
  readonly pincodes: readonly string[];
  readonly isActive: boolean;
  readonly updatedAt: string;
}

/**
 * Derives a valid lowercase hyphen-delimited URL slug from a locality display name.
 */
export function slugifyLocalityName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Splits a comma- or whitespace-separated PIN code string into unique trimmed tokens.
 */
export function parseLocalityPincodesText(raw: string): string[] {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  return Array.from(new Set(tokens));
}

const localityPayloadSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Locality name must be at least 2 characters.")
    .max(100, "Locality name cannot exceed 100 characters."),
  slug: z.string().trim().toLowerCase().pipe(slugSchema),
  city: z
    .string()
    .trim()
    .min(2, "City name must be at least 2 characters.")
    .max(100, "City name cannot exceed 100 characters."),
  stateName: z.string().trim().max(100, "State name cannot exceed 100 characters.").default(""),
  pincodes: z
    .array(indianPincodeSchema)
    .min(1, "Enter at least one valid 6-digit Indian PIN code.")
    .max(50, "Cannot assign more than 50 PIN codes to a single locality.")
    .transform((items) => Array.from(new Set(items))),
  isActive: z.boolean().default(true),
});

/** Validated payload for creating a new service locality as an `aal2` admin. */
export const createLocalitySchema = localityPayloadSchema;
export type CreateLocalityInput = z.infer<typeof createLocalitySchema>;

/** Validated payload for updating an existing service locality as an `aal2` admin. */
export const updateLocalitySchema = localityPayloadSchema.extend({
  id: uuidSchema,
});
export type UpdateLocalityInput = z.infer<typeof updateLocalitySchema>;

/** Validated payload for toggling active visibility of an existing locality. */
export const toggleLocalityActiveSchema = z.object({
  id: uuidSchema,
  isActive: z.boolean(),
});
export type ToggleLocalityActiveInput = z.infer<typeof toggleLocalityActiveSchema>;
