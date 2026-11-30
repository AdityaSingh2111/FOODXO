// src/lib/cart/session-cart-parser.ts
// Pure client-safe types, normalizers, and URL builders for sessionStorage cart persistence.
import { routes } from "@/config/routes";
import { DIETARY_TYPES } from "@/lib/validation/catalog.schema";

import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface SessionCartItemMetadata {
  readonly name: string;
  readonly unitPricePaise: number;
  readonly dietaryType: DietaryType;
  readonly maxAllowed: number;
}

export interface SessionCartItem {
  readonly menuScheduleItemId: string;
  readonly name: string;
  readonly unitPricePaise: number;
  readonly quantity: number;
  readonly dietaryType: DietaryType;
  readonly maxAllowed: number;
}

export interface SessionCartMetadata {
  readonly kitchenName?: string | undefined;
  readonly kitchenSlug?: string | undefined;
  readonly scheduleLabel?: string | undefined;
  readonly itemsById?: Readonly<Record<string, SessionCartItemMetadata>> | undefined;
}

export interface StoredScheduleCart {
  readonly kitchenId: string;
  readonly scheduleId: string;
  readonly quantities: Record<string, number>;
  readonly kitchenName?: string | undefined;
  readonly kitchenSlug?: string | undefined;
  readonly scheduleLabel?: string | undefined;
  readonly itemsById?: Record<string, SessionCartItemMetadata> | undefined;
}

export interface SessionCartSummary {
  readonly itemCount: number;
  readonly subtotalPaise: number;
  readonly kitchenId: string | null;
  readonly kitchenName: string | null;
  readonly kitchenSlug: string | null;
  readonly scheduleId: string | null;
  readonly scheduleLabel: string | null;
  readonly items: readonly SessionCartItem[];
  readonly checkoutHref: string | null;
}

export const EMPTY_CART_SUMMARY: SessionCartSummary = Object.freeze({
  itemCount: 0,
  subtotalPaise: 0,
  kitchenId: null,
  kitchenName: null,
  kitchenSlug: null,
  scheduleId: null,
  scheduleLabel: null,
  items: Object.freeze([]),
  checkoutHref: null,
});

/**
 * Serializes item quantities into the compact `itemId:qty,...` URL checkout format.
 */
export function encodeCartItemsQuery(quantities: Record<string, number>): string {
  return Object.entries(quantities)
    .filter(([, qty]) => Number.isInteger(qty) && qty > 0)
    .map(([itemId, qty]) => `${itemId}:${String(qty)}`)
    .join(",");
}

/**
 * Builds the canonical checkout handoff URL for a kitchen, schedule, and item quantity map.
 */
export function buildCheckoutHref(
  kitchenId: string,
  scheduleId: string,
  quantities: Record<string, number>
): string {
  const encodedItems = encodeCartItemsQuery(quantities);
  if (!encodedItems) {
    return routes.customer.checkout;
  }
  return `${routes.customer.checkout}?kitchenId=${encodeURIComponent(kitchenId)}&scheduleId=${encodeURIComponent(scheduleId)}&items=${encodeURIComponent(encodedItems)}`;
}

/**
 * Normalizes an arbitrary parsed `quantities` value into positive integer counts.
 */
export function parseQuantitiesMap(raw: unknown): Record<string, number> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return {};
  }
  const normalized: Record<string, number> = {};
  for (const [entryKey, entryVal] of Object.entries(raw)) {
    if (typeof entryVal === "number" && Number.isInteger(entryVal) && entryVal > 0) {
      normalized[entryKey] = entryVal;
    }
  }
  return normalized;
}

function isDietaryType(raw: unknown): raw is DietaryType {
  return typeof raw === "string" && (DIETARY_TYPES as readonly string[]).includes(raw);
}

function toFieldMap(raw: unknown): Map<string, unknown> | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  return new Map<string, unknown>(Object.entries(raw));
}

function parseItemMetadataMap(raw: unknown): Record<string, SessionCartItemMetadata> | undefined {
  const outer = toFieldMap(raw);
  if (!outer) return undefined;

  const result: Record<string, SessionCartItemMetadata> = {};
  for (const [itemId, entry] of outer.entries()) {
    const fields = toFieldMap(entry);
    if (!fields) continue;

    const name = fields.get("name");
    const unitPricePaise = fields.get("unitPricePaise");
    const maxAllowedRaw = fields.get("maxAllowed");
    const dietaryTypeRaw = fields.get("dietaryType");

    if (
      typeof name === "string" &&
      typeof unitPricePaise === "number" &&
      Number.isInteger(unitPricePaise) &&
      unitPricePaise >= 0
    ) {
      const maxAllowed =
        typeof maxAllowedRaw === "number" && Number.isInteger(maxAllowedRaw) && maxAllowedRaw >= 0
          ? maxAllowedRaw
          : 10;
      result[itemId] = {
        name,
        unitPricePaise,
        dietaryType: isDietaryType(dietaryTypeRaw) ? dietaryTypeRaw : "veg",
        maxAllowed,
      };
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function readOptionalString(fields: Map<string, unknown>, key: string): string | undefined {
  const val = fields.get(key);
  return typeof val === "string" && val.trim().length > 0 ? val : undefined;
}

/**
 * Safely parses a JSON-serialized cart record from `sessionStorage` without unsafe casts.
 */
export function parseStoredScheduleCart(
  rawValue: string,
  scheduleId: string
): StoredScheduleCart | null {
  try {
    const parsed: unknown = JSON.parse(rawValue);
    const fields = toFieldMap(parsed);
    if (!fields) return null;

    const kitchenId = fields.get("kitchenId");
    if (typeof kitchenId !== "string" || !fields.has("quantities")) {
      return null;
    }

    return {
      kitchenId,
      scheduleId,
      quantities: parseQuantitiesMap(fields.get("quantities")),
      kitchenName: readOptionalString(fields, "kitchenName"),
      kitchenSlug: readOptionalString(fields, "kitchenSlug"),
      scheduleLabel: readOptionalString(fields, "scheduleLabel"),
      itemsById: parseItemMetadataMap(fields.get("itemsById")),
    };
  } catch {
    return null;
  }
}

/**
 * Converts a parsed `StoredScheduleCart` into a frozen `SessionCartSummary` snapshot.
 */
export function buildSummaryFromStoredCart(stored: StoredScheduleCart): SessionCartSummary {
  const items: SessionCartItem[] = [];
  for (const [menuScheduleItemId, quantity] of Object.entries(stored.quantities)) {
    if (quantity <= 0) continue;
    const meta = stored.itemsById?.[menuScheduleItemId];
    items.push(
      Object.freeze({
        menuScheduleItemId,
        name: meta?.name ?? "Meal item",
        unitPricePaise: meta?.unitPricePaise ?? 0,
        quantity,
        dietaryType: meta?.dietaryType ?? "veg",
        maxAllowed: meta?.maxAllowed ?? Math.max(quantity, 10),
      })
    );
  }

  const itemCount = items.reduce((sum, entry) => sum + entry.quantity, 0);
  if (itemCount <= 0) {
    return EMPTY_CART_SUMMARY;
  }
  const subtotalPaise = items.reduce(
    (sum, entry) => sum + entry.unitPricePaise * entry.quantity,
    0
  );

  return Object.freeze({
    itemCount,
    subtotalPaise,
    kitchenId: stored.kitchenId,
    kitchenName: stored.kitchenName ?? null,
    kitchenSlug: stored.kitchenSlug ?? null,
    scheduleId: stored.scheduleId,
    scheduleLabel: stored.scheduleLabel ?? null,
    items: Object.freeze(items),
    checkoutHref: buildCheckoutHref(stored.kitchenId, stored.scheduleId, stored.quantities),
  });
}
