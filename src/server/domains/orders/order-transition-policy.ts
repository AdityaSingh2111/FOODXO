// src/server/domains/orders/order-transition-policy.ts
// Verifies actor ownership, chef/delivery roles, and admin AAL2 permissions for order transitions.
import "server-only";

import { canTransitionOrder } from "@/lib/domain/state-machines";
import { AppError } from "@/lib/errors/app-error";
import { getKitchenByOwnerId } from "@/server/data/repositories";

import type { StateMachineActor } from "@/lib/domain/state-machines";
import type { AuthorizedActor } from "@/server/auth/authorize";
import type { Enums } from "@/server/data/database.types";
import type { OrderWithItems } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Validates whether `actor` holds permission to advance `order` to `toStatus`. */
export async function assertOrderTransitionEligible(
  db: TypedSupabaseClient,
  actor: AuthorizedActor,
  order: OrderWithItems,
  toStatus: Enums<"order_status">
): Promise<void> {
  const isOwner = order.customer_id === actor.userId;
  const chefKitchen = actor.roles.includes("chef")
    ? await getKitchenByOwnerId(db, actor.userId)
    : null;
  const isChefOwner = chefKitchen?.id === order.kitchen_id;
  const isDeliveryOp = actor.roles.includes("delivery_operator");
  const isAdminRole = actor.roles.includes("admin");

  const nonAdminActors: StateMachineActor[] = [];
  if (isChefOwner) nonAdminActors.push("chef");
  if (isDeliveryOp) nonAdminActors.push("delivery_operator");
  if (isOwner) nonAdminActors.push("customer");

  if (nonAdminActors.some((role) => canTransitionOrder(order.status, toStatus, role))) {
    return;
  }

  if (isAdminRole && canTransitionOrder(order.status, toStatus, "admin")) {
    if (actor.aal !== "aal2") {
      throw new AppError(
        "MFA_REQUIRED",
        "Multi-factor authentication (aal2) verification is required for administrative transitions."
      );
    }
    return;
  }

  if (!isOwner && !isChefOwner && !isDeliveryOp && !(isAdminRole && actor.aal === "aal2")) {
    throw new AppError("FORBIDDEN", "You do not have permission to update this order.");
  }

  throw new AppError(
    "INVALID_STATE_TRANSITION",
    `Order transition from ${order.status} to ${toStatus} is not permitted.`
  );
}
