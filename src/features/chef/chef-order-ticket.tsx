// src/features/chef/chef-order-ticket.tsx
// Kitchen-first chef order ticket displaying ORD-XXXX · Slot Window, customer area, itemized quantities, and 48px actions.
"use client";

import { Clock, MapPin, User } from "lucide-react";
import { useState } from "react";

import { ORDER_STATUS_META } from "@/components/patterns";
import {
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  Input,
  StatusIndicator,
} from "@/components/ui";
import { canTransitionOrder } from "@/lib/domain/state-machines";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { OrderStatus } from "@/lib/domain/state-machines";

export interface ChefOrderTicketLineItem {
  readonly name: string;
  readonly quantity: number;
}

export interface ChefOrderTicketProps {
  readonly id: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
  readonly totalPaise: number;
  readonly createdAt: string;
  readonly slotWindowLabel?: string | undefined;
  readonly customerName?: string | undefined;
  readonly deliveryArea?: string | undefined;
  readonly items?: readonly ChefOrderTicketLineItem[] | undefined;
  readonly itemSummary?: string | undefined;
  readonly isBusy: boolean;
  readonly onTransition: (orderId: string, toStatus: OrderStatus, deliveryPin?: string) => void;
  readonly onOpenReject: () => void;
}

function parseLineItems(
  items: readonly ChefOrderTicketLineItem[] | undefined,
  itemSummary?: string
): readonly ChefOrderTicketLineItem[] {
  if (items && items.length > 0) return items;
  if (!itemSummary) return [];
  return itemSummary
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^(.*)\s+[×x](\d+)$/i);
      if (match?.[1] && match[2]) {
        return { name: match[1].trim(), quantity: Number(match[2]) };
      }
      return { name: part, quantity: 1 };
    });
}

/**
 * Kitchen fulfilment ticket highlighting slot window, recipient + area, itemized dish counts, and 48px action buttons.
 */
export function ChefOrderTicket({
  id,
  orderNumber,
  status,
  totalPaise,
  createdAt,
  slotWindowLabel,
  customerName,
  deliveryArea,
  items,
  itemSummary,
  isBusy,
  onTransition,
  onOpenReject,
}: ChefOrderTicketProps) {
  const [handoverPin, setHandoverPin] = useState("");
  const statusMeta = ORDER_STATUS_META[status];
  const lineItems = parseLineItems(items, itemSummary);
  const canAccept = canTransitionOrder(status, "accepted", "chef");
  const canReject = canTransitionOrder(status, "rejected", "chef");
  const canPrepare = canTransitionOrder(status, "preparing", "chef");
  const canReady = canTransitionOrder(status, "ready_for_pickup", "chef");
  const canDispatch = canTransitionOrder(status, "out_for_delivery", "chef");
  const canConfirmDelivered =
    status === "out_for_delivery" && canTransitionOrder(status, "delivered", "chef");
  const hasActions =
    canAccept || canReject || canPrepare || canReady || canDispatch || canConfirmDelivered;

  return (
    <Card className="flex flex-col justify-between overflow-hidden">
      <CardHeader className="border-border-subtle/70 bg-surface-muted/40 space-y-2 border-b pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-display text-text-primary truncate text-base font-bold tracking-tight sm:text-lg">
              <span className="tabular-nums-currency font-mono uppercase">{orderNumber}</span>
              {slotWindowLabel ? (
                <span className="text-text-secondary font-sans text-sm font-medium capitalize">
                  {" "}
                  · {slotWindowLabel}
                </span>
              ) : null}
            </p>
            <p className="text-text-tertiary mt-0.5 flex items-center gap-1 text-xs">
              <Clock aria-hidden="true" className="size-3.5 shrink-0" />
              <span>{formatIstDateTime(createdAt)}</span>
            </p>
          </div>
          <StatusIndicator label={statusMeta.label} tone={statusMeta.tone} />
        </div>
      </CardHeader>

      <CardContent className="space-y-3 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div className="min-w-0 space-y-0.5">
            <p className="text-text-primary flex items-center gap-1.5 font-semibold">
              <User aria-hidden="true" className="text-text-secondary size-3.5 shrink-0" />
              <span className="truncate">{customerName ?? "Verified customer"}</span>
            </p>
            {deliveryArea ? (
              <p className="text-text-secondary flex items-center gap-1.5 text-xs">
                <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                <span className="truncate">{deliveryArea}</span>
              </p>
            ) : null}
          </div>
          <span className="tabular-nums-currency text-text-secondary text-sm font-semibold">
            {formatInrFromPaise(totalPaise)}
          </span>
        </div>

        <ul
          aria-label="Order items to prepare"
          className="border-border-subtle bg-surface-muted/50 divide-border-subtle/60 divide-y rounded-[var(--radius-md)] border px-3 py-2"
        >
          {lineItems.map((line, index) => (
            <li
              key={`${line.name}-${index}`}
              className="flex items-center gap-2.5 py-1.5 text-sm font-semibold first:pt-0.5 last:pb-0.5"
            >
              <span className="bg-primary-subtle text-primary inline-flex min-w-8 items-center justify-center rounded-[var(--radius-sm)] px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums">
                {line.quantity} ×
              </span>
              <span className="text-text-primary min-w-0 flex-1">{line.name}</span>
            </li>
          ))}
        </ul>
      </CardContent>

      {hasActions ? (
        <CardFooter className="border-border-subtle/70 flex flex-col gap-2 border-t pt-3 sm:flex-row">
          {canAccept ? (
            <Button
              type="button"
              size="lg"
              isLoading={isBusy}
              className="min-h-[48px] w-full sm:flex-1"
              onClick={() => onTransition(id, "accepted")}
            >
              Accept Order
            </Button>
          ) : null}
          {canReject ? (
            <Button
              type="button"
              variant="destructive"
              size="lg"
              disabled={isBusy}
              className="min-h-[48px] w-full sm:w-auto sm:min-w-28"
              onClick={onOpenReject}
            >
              Reject
            </Button>
          ) : null}
          {canPrepare ? (
            <Button
              type="button"
              size="lg"
              isLoading={isBusy}
              className="min-h-[48px] w-full sm:flex-1"
              onClick={() => onTransition(id, "preparing")}
            >
              Start Cooking
            </Button>
          ) : null}
          {canReady ? (
            <Button
              type="button"
              size="lg"
              isLoading={isBusy}
              className="min-h-[48px] w-full sm:flex-1"
              onClick={() => onTransition(id, "ready_for_pickup")}
            >
              Mark Ready
            </Button>
          ) : null}
          {canDispatch ? (
            <Button
              type="button"
              size="lg"
              isLoading={isBusy}
              className="min-h-[48px] w-full sm:flex-1"
              onClick={() => onTransition(id, "out_for_delivery")}
            >
              Dispatch Delivery
            </Button>
          ) : null}
          {canConfirmDelivered ? (
            <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{4}"
                maxLength={4}
                aria-label="Customer 4-digit handover PIN"
                placeholder="4-digit PIN"
                value={handoverPin}
                onChange={(e) => setHandoverPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                className="min-h-[44px] w-full text-center font-mono text-base tracking-widest tabular-nums sm:w-32"
              />
              <Button
                type="button"
                size="lg"
                isLoading={isBusy}
                disabled={handoverPin.length !== 4}
                className="min-h-[48px] w-full sm:flex-1"
                onClick={() => onTransition(id, "delivered", handoverPin)}
              >
                Confirm Delivery
              </Button>
            </div>
          ) : null}
        </CardFooter>
      ) : null}
    </Card>
  );
}
