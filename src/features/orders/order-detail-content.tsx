// src/features/orders/order-detail-content.tsx
// State-aware customer order detail layout hoisting ManualUpiPanel during awaiting_payment and progress once paid.
import Link from "next/link";

import {
  MoneyDisplay,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  ResponsiveDetailsDisclosure,
} from "@/components/patterns";
import { Button, Card, CardContent, CardHeader, CardTitle, StatusIndicator } from "@/components/ui";
import { routes } from "@/config/routes";
import { DeliveryPinBanner } from "@/features/orders/delivery-pin-banner";
import { OrderActionsPanel } from "@/features/orders/order-actions-panel";
import {
  DeliverySnapshotCard,
  OrderBreakdownCard,
  OrderRefundsCard,
} from "@/features/orders/order-detail-sections";
import { OrderPaymentSection } from "@/features/orders/order-payment-section";
import { OrderProgressStepper } from "@/features/orders/order-progress-stepper";
import { ReorderButton } from "@/features/orders/reorder-button";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { OrderTimelineEntry } from "@/components/patterns";
import type {
  OrderItemLineView,
  OrderRefundItemView,
} from "@/features/orders/order-detail-sections";
import type { ManualUpiPaymentStatus, OrderStatus } from "@/lib/domain/state-machines";

export interface OrderDetailContentProps {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly invoiceNumber?: string | null | undefined;
  readonly orderStatus: OrderStatus;
  readonly createdAt: string;
  readonly subtotalPaise: number;
  readonly packagingFeePaise: number;
  readonly deliveryFeePaise: number;
  readonly discountPaise: number;
  readonly taxPaise: number;
  readonly grandTotalPaise: number;
  readonly walletAppliedPaise?: number | undefined;
  readonly deliveryAddressSnapshot: unknown;
  readonly kitchen: { readonly slug: string; readonly displayName: string } | null;
  readonly payment: {
    readonly id: string;
    readonly status: ManualUpiPaymentStatus;
    readonly amountPaise: number;
    readonly submittedUtr: string | null;
    readonly verificationNote: string | null;
  } | null;
  readonly upiInstructions: {
    readonly merchantVpa: string | null;
    readonly merchantPayeeName: string | null;
  };
  readonly orderItems: readonly OrderItemLineView[];
  readonly refunds: readonly OrderRefundItemView[];
  readonly history: readonly OrderTimelineEntry[];
  readonly remainingRefundablePaise: number;
  readonly cancelBeforeAccept: boolean;
  readonly cancelCutoffMinutes: number;
  readonly deliveryWindowStart: string;
  readonly canReorder: boolean;
  readonly deliveryHandoverPin?: string | null | undefined;
  readonly reviewSlot?: React.ReactNode | undefined;
  readonly paymentAvailability?: {
    readonly razorpayAvailable: boolean;
    readonly manualUpiAvailable: boolean;
  };
}

/** Renders `/orders/[id]` with hoisted payment panel when awaiting payment and timeline once paid. */
export function OrderDetailContent(props: OrderDetailContentProps) {
  const { orderStatus, kitchen, payment, upiInstructions, canReorder } = props;
  const statusMeta = ORDER_STATUS_META[orderStatus];
  const paymentMeta = payment ? PAYMENT_STATUS_META[payment.status] : null;
  const isAwaitingPayment = orderStatus === "awaiting_payment";

  const breakdownCard = (
    <OrderBreakdownCard
      items={props.orderItems}
      subtotalPaise={props.subtotalPaise}
      packagingFeePaise={props.packagingFeePaise}
      deliveryFeePaise={props.deliveryFeePaise}
      discountPaise={props.discountPaise}
      taxPaise={props.taxPaise}
      grandTotalPaise={props.grandTotalPaise}
      walletAppliedPaise={props.walletAppliedPaise}
    />
  );

  const addressCard = <DeliverySnapshotCard snapshot={props.deliveryAddressSnapshot} />;
  const actionsPanel = (
    <OrderActionsPanel
      orderId={props.orderId}
      orderStatus={orderStatus}
      paymentId={payment?.id ?? null}
      paymentStatus={payment?.status ?? null}
      remainingRefundablePaise={props.remainingRefundablePaise}
      cancelBeforeAccept={props.cancelBeforeAccept}
      cancelCutoffMinutes={props.cancelCutoffMinutes}
      deliveryWindowStart={props.deliveryWindowStart}
    />
  );

  const progressCard = (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Order progress</CardTitle>
      </CardHeader>
      <CardContent>
        <OrderProgressStepper status={orderStatus} entries={props.history} />
      </CardContent>
    </Card>
  );

  return (
    <div>
      <div
        className={
          (canReorder && kitchen?.slug) || Boolean(props.invoiceNumber)
            ? "mb-3 flex flex-wrap items-center justify-end gap-2 lg:mb-5 lg:justify-between"
            : "hidden lg:mb-5 lg:flex lg:items-center lg:justify-between"
        }
      >
        <Button asChild variant="ghost" size="md" className="hidden px-2 lg:inline-flex">
          <Link href={routes.customer.orders}>← Your orders</Link>
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          {props.invoiceNumber ? (
            <Button asChild variant="outline" size="md" className="min-h-[44px]">
              <Link href={routes.customer.orderInvoice(props.orderId)}>View Tax Invoice</Link>
            </Button>
          ) : null}
          {canReorder && kitchen?.slug ? (
            <ReorderButton
              orderId={props.orderId}
              kitchenSlug={kitchen.slug}
              items={props.orderItems.map((item) => ({
                menuItemId: item.menuItemId ?? item.id,
                name: item.name,
                quantity: item.quantity,
              }))}
            />
          ) : null}
        </div>
      </div>

      <div className="space-y-3 sm:space-y-5">
        <header className="border-border-subtle bg-surface rounded-[var(--card-radius)] border px-3.5 py-2.5 sm:p-5">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="tabular-nums-currency text-text-secondary hidden text-xs font-semibold tracking-wide uppercase sm:block">
                {props.orderNumber}
                {props.invoiceNumber ? ` · Invoice ${props.invoiceNumber}` : ""}
              </p>
              <h1 className="font-display text-text-primary truncate text-lg font-bold tracking-tight sm:text-2xl">
                {kitchen?.displayName ?? "Home kitchen order"}
              </h1>
              <p className="text-text-tertiary truncate text-xs">
                Placed {formatIstDateTime(props.createdAt)}
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
              <div className="flex flex-wrap justify-end gap-1.5">
                <StatusIndicator label={statusMeta.label} tone={statusMeta.tone} />
                {paymentMeta ? (
                  <StatusIndicator
                    label={paymentMeta.label}
                    tone={paymentMeta.tone}
                    className="hidden sm:inline-flex"
                  />
                ) : null}
              </div>
              <MoneyDisplay amountPaise={props.grandTotalPaise} size="sm" />
            </div>
          </div>
        </header>

        <section
          aria-labelledby="order-tracking-sections-heading"
          className="space-y-4 sm:space-y-6"
        >
          <h2 id="order-tracking-sections-heading" className="sr-only">
            Payment, summary, and tracking timeline
          </h2>

          {isAwaitingPayment ? (
            <>
              {payment ? (
                <OrderPaymentSection
                  orderId={props.orderId}
                  orderNumber={props.orderNumber}
                  orderStatus={orderStatus}
                  payment={payment}
                  upiInstructions={upiInstructions}
                  razorpayAvailable={props.paymentAvailability?.razorpayAvailable ?? false}
                  manualUpiAvailable={props.paymentAvailability?.manualUpiAvailable ?? true}
                />
              ) : null}

              <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
                <ResponsiveDetailsDisclosure
                  summary={`View order items & bill (${formatInrFromPaise(props.grandTotalPaise)})`}
                >
                  {breakdownCard}
                </ResponsiveDetailsDisclosure>

                <div className="space-y-3 sm:space-y-4">
                  <ResponsiveDetailsDisclosure summary="View delivery address">
                    {addressCard}
                  </ResponsiveDetailsDisclosure>
                  {actionsPanel}
                </div>
              </div>

              <OrderRefundsCard refunds={props.refunds} />
              {progressCard}
            </>
          ) : (
            <>
              {orderStatus === "out_for_delivery" && props.deliveryHandoverPin ? (
                <DeliveryPinBanner pin={props.deliveryHandoverPin} />
              ) : null}
              {progressCard}
              {props.reviewSlot}

              <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
                {breakdownCard}
                <div className="space-y-4">
                  {addressCard}
                  {actionsPanel}
                </div>
              </div>

              <OrderRefundsCard refunds={props.refunds} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
