// src/server/domains/orders/customer-order-tracker.service.ts
// Authoritative optional read helper resolving a signed-in customer's latest active order.
import "server-only";

import { cache } from "react";

import { authorize } from "@/server/auth/authorize";
import { getLatestCustomerActiveOrderSummary } from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import type { OrderStatus } from "@/lib/domain/state-machines";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface ActiveOrderTrackerSummary {
  readonly id: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
  readonly kitchenName: string;
  readonly totalPaise: number;
}

async function readCustomerActiveOrder(
  db: TypedSupabaseClient
): Promise<ActiveOrderTrackerSummary | null> {
  const actor = await authorize({ client: db });
  const row = await getLatestCustomerActiveOrderSummary(db, actor.userId);
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    orderNumber: row.order_number,
    status: row.status,
    kitchenName: row.kitchens?.display_name ?? "Home kitchen",
    totalPaise: row.grand_total_paise,
  };
}

const loadOptionalCustomerActiveOrder = cache(
  async (): Promise<ActiveOrderTrackerSummary | null> => {
    try {
      const db = await createServerSupabaseClient();
      return await readCustomerActiveOrder(db);
    } catch {
      return null;
    }
  }
);

/**
 * Safely returns the authenticated customer's latest non-terminal active order, or `null`
 * for anonymous visitors or customers without in-flight orders.
 */
export async function getOptionalCustomerActiveOrder(
  client?: TypedSupabaseClient
): Promise<ActiveOrderTrackerSummary | null> {
  if (!client) {
    return loadOptionalCustomerActiveOrder();
  }
  try {
    return await readCustomerActiveOrder(client);
  } catch {
    return null;
  }
}
