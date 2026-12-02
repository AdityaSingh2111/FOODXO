// src/lib/domain/state-machines.ts
// Authoritative status enums, actor permissions, and transition evaluators for Orders,
// Stage-1 Manual UPI Payments (kept separate from future PaymentProvider), and Manual Refunds.

export const STATE_MACHINE_ACTORS = [
  "customer",
  "chef",
  "admin",
  "delivery_operator",
  "system",
] as const;

export type StateMachineActor = (typeof STATE_MACHINE_ACTORS)[number];

export const ORDER_STATUSES = [
  "awaiting_payment",
  "placed",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
  "delivered",
  "completed",
  "rejected",
  "cancelled",
  "delivery_failed",
  "expired",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** In-flight customer order states eligible for Active Orders spotlight and live tracking. */
export const ACTIVE_CUSTOMER_ORDER_STATUSES: readonly OrderStatus[] = [
  "awaiting_payment",
  "placed",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
] as const;

/**
 * Stage-1 Manual UPI payment states. Kept separate from future automated `PaymentProvider` states.
 */
export const MANUAL_UPI_PAYMENT_STATUSES = [
  "initiated",
  "submitted",
  "under_review",
  "verified",
  "rejected",
  "expired",
] as const;

export type ManualUpiPaymentStatus = (typeof MANUAL_UPI_PAYMENT_STATUSES)[number];

/**
 * Strictly manual four-state refund workflow (no automated refund workers or retries).
 */
export const MANUAL_REFUND_STATUSES = ["requested", "approved", "processed", "rejected"] as const;

export type ManualRefundStatus = (typeof MANUAL_REFUND_STATUSES)[number];

type TransitionMap<S extends string> = Record<S, Partial<Record<S, readonly StateMachineActor[]>>>;

const ORDER_TRANSITION_MAP: TransitionMap<OrderStatus> = {
  awaiting_payment: {
    // Only authorised payment verification (system orchestrator / admin) can place an order.
    placed: ["system", "admin"],
    cancelled: ["customer", "admin"],
    expired: ["system", "admin"],
  },
  placed: {
    accepted: ["chef", "admin"],
    rejected: ["chef", "admin"],
    cancelled: ["customer", "admin", "system"],
  },
  accepted: {
    preparing: ["chef", "admin"],
    cancelled: ["admin"],
  },
  preparing: {
    ready_for_pickup: ["chef", "admin"],
    cancelled: ["admin"],
  },
  ready_for_pickup: {
    out_for_delivery: ["chef", "delivery_operator", "admin"],
    delivered: ["chef", "delivery_operator", "admin"],
    cancelled: ["admin"],
  },
  out_for_delivery: {
    delivered: ["delivery_operator", "chef", "admin"],
    delivery_failed: ["delivery_operator", "admin"],
  },
  delivered: {
    completed: ["system", "customer", "admin"],
  },
  delivery_failed: {
    out_for_delivery: ["delivery_operator", "admin"],
    cancelled: ["admin"],
  },
  completed: {},
  rejected: {},
  cancelled: {},
  expired: {},
};

const MANUAL_UPI_TRANSITION_MAP: TransitionMap<ManualUpiPaymentStatus> = {
  initiated: {
    submitted: ["customer"],
    expired: ["system", "admin"],
  },
  submitted: {
    // Customer UTR submission never directly verifies payment; admin must inspect first.
    under_review: ["admin"],
    expired: ["system", "admin"],
  },
  under_review: {
    verified: ["admin"],
    rejected: ["admin"],
    expired: ["system", "admin"],
  },
  verified: {},
  rejected: {},
  expired: {},
};

const MANUAL_REFUND_TRANSITION_MAP: TransitionMap<ManualRefundStatus> = {
  requested: {
    approved: ["admin"],
    rejected: ["admin"],
  },
  approved: {
    processed: ["admin"],
  },
  processed: {},
  rejected: {},
};

function isTransitionAllowed<S extends string>(
  map: TransitionMap<S>,
  from: S,
  to: S,
  actor: StateMachineActor
): boolean {
  const allowedActors = map[from]?.[to];
  return allowedActors !== undefined && allowedActors.includes(actor);
}

/**
 * Evaluates whether `actor` may transition an order from `from` to `to`.
 */
export function canTransitionOrder(
  from: OrderStatus,
  to: OrderStatus,
  actor: StateMachineActor
): boolean {
  return isTransitionAllowed(ORDER_TRANSITION_MAP, from, to, actor);
}

/**
 * Evaluates whether `actor` may transition a Stage-1 Manual UPI payment from `from` to `to`.
 */
export function canTransitionManualUpiPayment(
  from: ManualUpiPaymentStatus,
  to: ManualUpiPaymentStatus,
  actor: StateMachineActor
): boolean {
  return isTransitionAllowed(MANUAL_UPI_TRANSITION_MAP, from, to, actor);
}

/**
 * Evaluates whether `actor` may transition a manual refund from `from` to `to`.
 */
export function canTransitionManualRefund(
  from: ManualRefundStatus,
  to: ManualRefundStatus,
  actor: StateMachineActor
): boolean {
  return isTransitionAllowed(MANUAL_REFUND_TRANSITION_MAP, from, to, actor);
}
