// src/lib/validation/location.schema.ts
// Client-safe Zod validation schemas for coordinates, geocoding queries, device location, and waitlist.
import { z } from "zod";

/** Valid WGS-84 latitude in decimal degrees [-90, 90]. */
export const latitudeSchema = z
  .number()
  .finite("Latitude must be a finite number.")
  .min(-90, "Latitude must be between -90 and 90.")
  .max(90, "Latitude must be between -90 and 90.");

/** Valid WGS-84 longitude in decimal degrees [-180, 180]. */
export const longitudeSchema = z
  .number()
  .finite("Longitude must be a finite number.")
  .min(-180, "Longitude must be between -180 and 180.")
  .max(180, "Longitude must be between -180 and 180.");

/** Validated WGS-84 coordinate pair. */
export const coordinatesSchema = z.object({
  lat: latitudeSchema,
  lng: longitudeSchema,
});

export type CoordinatesInput = z.infer<typeof coordinatesSchema>;

/** Validated query parameters for `/api/location/reverse`. */
export const reverseGeocodeQuerySchema = z.object({
  lat: z.coerce.number().pipe(latitudeSchema),
  lng: z.coerce.number().pipe(longitudeSchema),
});

/** Validated query parameters for `/api/location/search`. */
export const locationSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2, "Enter at least 2 characters to search.")
    .max(120, "Search query cannot exceed 120 characters."),
});

export const DEVICE_LOCATION_SOURCES = ["gps", "pin", "locality"] as const;

export const deviceLocationSourceSchema = z.enum(DEVICE_LOCATION_SOURCES);

/** Validated persisted device location stored in client storage and SSR cookie. */
export const deviceLocationSchema = z.object({
  lat: latitudeSchema,
  lng: longitudeSchema,
  label: z.string().trim().min(1).max(160),
  postalCode: z.string().trim().max(20).nullable(),
  source: deviceLocationSourceSchema,
});

export type DeviceLocationPayload = z.infer<typeof deviceLocationSchema>;

/** Payload submitted when requesting kitchens in an unserviceable area. */
export const submitLocationWaitlistSchema = z.object({
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  areaLabel: z
    .string()
    .trim()
    .min(1, "Area name is required.")
    .max(200, "Area name cannot exceed 200 characters."),
  postalCode: z.string().trim().max(20).nullable().optional(),
  contactEmail: z
    .string()
    .trim()
    .email("Please enter a valid email address.")
    .max(320, "Email address cannot exceed 320 characters.")
    .nullable()
    .optional(),
});

export type SubmitLocationWaitlistInput = z.infer<typeof submitLocationWaitlistSchema>;
