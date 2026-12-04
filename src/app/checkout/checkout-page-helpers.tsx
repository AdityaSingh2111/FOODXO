// src/app/checkout/checkout-page-helpers.tsx
// Pure item-parsing helpers and shared empty/error state shell for the /checkout Server Component.
import { ShoppingBag } from "lucide-react";
import Link from "next/link";

import { Button, EmptyState } from "@/components/ui";
import { DIETARY_TYPES, uuidSchema } from "@/lib/validation";

import type { CheckoutLineItemView } from "@/features/checkout/checkout-flow";
import type { DietaryType } from "@/lib/validation/catalog.schema";
import type { getPublishedScheduleWithItems } from "@/server/domains/catalog/catalog.service";

type PublishedSchedule = Awaited<ReturnType<typeof getPublishedScheduleWithItems>>;

/** Parses comma-delimited `scheduleItemId:qty` checkout search params safely. */
export function parseCheckoutItemQuantities(rawItems: string | undefined): Map<string, number> {
  const result = new Map<string, number>();
  if (!rawItems) return result;

  for (const part of rawItems.split(",")) {
    const [rawId, rawQty] = part.split(":");
    const idCheck = uuidSchema.safeParse(rawId?.trim());
    const qty = Number.parseInt(rawQty ?? "", 10);
    if (idCheck.success && Number.isInteger(qty) && qty > 0 && qty <= 50) {
      result.set(idCheck.data, qty);
    }
  }
  return result;
}

function normalizeDietaryType(raw: string): DietaryType {
  return (DIETARY_TYPES as readonly string[]).includes(raw) ? (raw as DietaryType) : "veg";
}

/** Builds typed checkout header metadata consistently for empty and populated views. */
export function buildCheckoutHeader(backHref: string, backLabel: string, title = "Checkout") {
  return { title, backHref, backLabel, showAccount: false } as const;
}

/** Projects published schedule entries matching requested cart item quantities into line items. */
export function buildCheckoutLineItems(
  schedule: PublishedSchedule,
  requestedQuantities: ReadonlyMap<string, number>
): CheckoutLineItemView[] {
  return schedule.menu_schedule_items
    .filter((entry) => entry.menu_items && requestedQuantities.has(entry.id))
    .map((entry) => {
      const dish = entry.menu_items;
      const remaining = Math.max(
        0,
        entry.total_portions - entry.reserved_portions - entry.sold_portions
      );
      return {
        menuScheduleItemId: entry.id,
        name: dish?.name ?? "Meal item",
        portionDescription: dish?.portion_description ?? "1 portion",
        dietaryType: normalizeDietaryType(dish?.dietary_type ?? "veg"),
        unitPricePaise: entry.override_price_paise ?? dish?.base_price_paise ?? 0,
        packagingFeePaise: dish?.packaging_fee_paise ?? 0,
        quantity: requestedQuantities.get(entry.id) ?? 1,
        maxAllowed: Math.max(1, Math.min(remaining, entry.max_per_order)),
      };
    });
}

/** Renders a standardised EmptyState callout inside checkout for missing or expired schedules. */
export function CheckoutEmptyRouteState({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  readonly title: string;
  readonly description: string;
  readonly actionHref: string;
  readonly actionLabel: string;
}) {
  return (
    <EmptyState
      icon={<ShoppingBag className="size-5" />}
      title={title}
      description={description}
      action={
        <Button asChild size="md">
          <Link href={actionHref}>{actionLabel}</Link>
        </Button>
      }
    />
  );
}
