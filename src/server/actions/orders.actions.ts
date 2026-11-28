// src/server/actions/orders.actions.ts
// Validated Next.js Server Actions for authorised order status transitions and cancellations.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { cancelCustomerOrder, transitionOrderStatus } from "@/server/domains/orders/orders.service";

import type { AppResult } from "@/lib/errors/app-error";
import type { TransitionOrderStatusResult } from "@/server/data/repositories";

/**
 * Advances an order status through the database state machine for chef/admin/delivery/customer actors.
 */
export async function transitionOrderStatusAction(
  input: unknown
): Promise<AppResult<TransitionOrderStatusResult>> {
  return runServerAction(async () => {
    const result = await transitionOrderStatus(input);
    revalidatePath(routes.customer.orders);
    revalidatePath(routes.customer.orderDetail(result.order_id));
    revalidatePath(routes.chef.orders);
    revalidatePath(routes.chef.orderDetail(result.order_id));
    return result;
  });
}

/**
 * Cancels a customer's own order after enforcing cancellation cutoff and status policies.
 */
export async function cancelCustomerOrderAction(
  orderId: string,
  reason: string
): Promise<AppResult<TransitionOrderStatusResult>> {
  return runServerAction(async () => {
    const result = await cancelCustomerOrder(orderId, reason);
    revalidatePath(routes.customer.orders);
    revalidatePath(routes.customer.orderDetail(result.order_id));
    revalidatePath(routes.chef.orders);
    return result;
  });
}
