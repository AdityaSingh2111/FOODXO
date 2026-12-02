// src/app/orders/[id]/page.tsx
// Non-indexed authenticated customer order tracking page with UPI UTR panel, timeline, and policy actions.
import Link from "next/link";
import { notFound } from "next/navigation";

import { ORDER_STATUS_META } from "@/components/patterns";
import { Button, Card, CardContent, CardHeader, CardTitle, StatusIndicator } from "@/components/ui";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { ManualUpiPanel } from "@/features/orders/manual-upi-panel";
import { OrderActionsPanel } from "@/features/orders/order-actions-panel";
import {
  DeliverySnapshotCard,
  OrderBreakdownCard,
  OrderRefundsCard,
} from "@/features/orders/order-detail-sections";
import { OrderProgressStepper } from "@/features/orders/order-progress-stepper";
import { ReorderButton } from "@/features/orders/reorder-button";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { uuidSchema } from "@/lib/validation";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { getOrderScheduleSummary } from "@/server/domains/catalog/catalog.service";
import { getApprovedKitchenById } from "@/server/domains/kitchens/kitchens.service";
import {
  getEffectiveRuntimeConfig,
  getPublicManualUpiInstructions,
} from "@/server/domains/operations/operations.service";
import {
  getAuthorizedOrderDetail,
  listAuthorizedOrderHistory,
} from "@/server/domains/orders/orders.service";
import { getAuthorizedOrderPayment } from "@/server/domains/payments/payments.service";
import { listAuthorizedOrderRefunds } from "@/server/domains/payments/refunds.service";

import type { StatusIndicatorProps } from "@/components/ui";
import type { ManualUpiPaymentStatus } from "@/lib/domain/state-machines";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

interface OrderDetailPageProps {
  params: Promise<{ id: string }>;
}

const PAYMENT_STATUS_META: Record<
  ManualUpiPaymentStatus,
  { label: string; tone: NonNullable<StatusIndicatorProps["tone"]> }
> = {
  initiated: { label: "Payment initiated", tone: "warning" },
  submitted: { label: "UTR submitted", tone: "info" },
  under_review: { label: "Under review", tone: "info" },
  verified: { label: "Payment verified", tone: "success" },
  rejected: { label: "UTR rejected", tone: "danger" },
  expired: { label: "Payment expired", tone: "neutral" },
};

export async function generateMetadata({ params }: OrderDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  return buildPageMetadata({
    title: "Order tracking",
    description: "Inspect payment verification status, delivery timeline, and refund actions.",
    canonicalPath: routes.customer.orderDetail(id),
    noIndex: true,
  });
}

/**
 * Authenticated customer order detail, UTR submission, and timeline page (`/orders/[id]`).
 */
export default async function OrderDetailPage({ params }: OrderDetailPageProps) {
  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }

  await requireAuthenticatedUser(routes.customer.orderDetail(parsedId.data));

  let order: Awaited<ReturnType<typeof getAuthorizedOrderDetail>>;
  try {
    order = await getAuthorizedOrderDetail(parsedId.data);
  } catch {
    notFound();
  }

  const [history, payment, refunds, kitchen, schedule, effectiveConfig, upiInstructions] =
    await Promise.all([
      listAuthorizedOrderHistory(order.id),
      getAuthorizedOrderPayment(order.id),
      listAuthorizedOrderRefunds(order.id),
      getApprovedKitchenById(order.kitchen_id).catch(() => null),
      getOrderScheduleSummary(order.schedule_id).catch(() => null),
      getEffectiveRuntimeConfig(),
      getPublicManualUpiInstructions(),
    ]);

  const reservedRefundPaise = refunds
    .filter((entry) => entry.status !== "rejected")
    .reduce((sum, entry) => sum + entry.amount_paise, 0);
  const remainingRefundablePaise = payment
    ? Math.max(0, payment.amount_paise - reservedRefundPaise)
    : 0;

  const statusMeta = ORDER_STATUS_META[order.status];
  const paymentMeta = payment ? PAYMENT_STATUS_META[payment.status] : null;
  const canReorder =
    (order.status === "delivered" ||
      order.status === "completed" ||
      order.status === "cancelled" ||
      order.status === "expired") &&
    Boolean(kitchen?.slug) &&
    order.order_items.length > 0;

  return (
    <AuthenticatedMarketplaceShell>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="md" className="px-2">
          <Link href={routes.customer.orders}>← Your orders</Link>
        </Button>
        {canReorder && kitchen?.slug ? (
          <ReorderButton
            kitchenSlug={kitchen.slug}
            items={order.order_items.map((item) => ({
              menuItemId: item.menu_item_id,
              name: item.item_name_snapshot,
              quantity: item.quantity,
            }))}
          />
        ) : null}
      </div>

      <header className="border-border-subtle bg-surface space-y-2 rounded-[var(--card-radius)] border p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <p className="tabular-nums-currency text-text-secondary text-xs font-semibold tracking-wide uppercase">
              {order.order_number}
              {order.invoice_number ? ` · Invoice ${order.invoice_number}` : ""}
            </p>
            <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight">
              {kitchen?.display_name ?? "Home kitchen order"}
            </h1>
            <p className="text-text-tertiary text-xs">
              Placed {formatIstDateTime(order.created_at)}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <StatusIndicator label={statusMeta.label} tone={statusMeta.tone} />
            {paymentMeta ? (
              <StatusIndicator label={paymentMeta.label} tone={paymentMeta.tone} />
            ) : null}
          </div>
        </div>
      </header>

      <section aria-labelledby="order-tracking-sections-heading" className="space-y-6">
        <h2 id="order-tracking-sections-heading" className="sr-only">
          Payment, summary, and tracking timeline
        </h2>

        {payment ? (
          <ManualUpiPanel
            orderId={order.id}
            paymentId={payment.id}
            orderNumber={order.order_number}
            orderStatus={order.status}
            paymentStatus={payment.status}
            amountPaise={payment.amount_paise}
            submittedUtr={payment.submitted_utr}
            verificationNote={payment.verification_note}
            merchantVpa={upiInstructions.merchantVpa}
            merchantPayeeName={upiInstructions.merchantPayeeName}
          />
        ) : null}

        <div className="grid gap-6 lg:grid-cols-2">
          <OrderBreakdownCard
            items={order.order_items.map((item) => ({
              id: item.id,
              name: item.item_name_snapshot,
              quantity: item.quantity,
              unitPricePaise: item.unit_price_paise,
              lineTotalPaise: item.line_total_paise,
            }))}
            subtotalPaise={order.subtotal_paise}
            packagingFeePaise={order.packaging_fee_paise}
            deliveryFeePaise={order.delivery_fee_paise}
            discountPaise={order.discount_paise}
            taxPaise={order.food_tax_paise + order.delivery_tax_paise}
            grandTotalPaise={order.grand_total_paise}
          />

          <div className="space-y-4">
            <DeliverySnapshotCard snapshot={order.delivery_address_snapshot} />

            <OrderActionsPanel
              orderId={order.id}
              orderStatus={order.status}
              paymentId={payment?.id ?? null}
              paymentStatus={payment?.status ?? null}
              remainingRefundablePaise={remainingRefundablePaise}
              cancelBeforeAccept={effectiveConfig.customerCancelBeforeAccept}
              cancelCutoffMinutes={effectiveConfig.customerCancelCutoffMinutes}
              deliveryWindowStart={schedule?.delivery_window_start ?? order.created_at}
            />
          </div>
        </div>

        <OrderRefundsCard
          refunds={refunds.map((refund) => ({
            id: refund.id,
            amountPaise: refund.amount_paise,
            status: refund.status,
            reasonCode: refund.reason_code,
            reasonNote: refund.reason_note,
            createdAt: refund.created_at,
          }))}
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Order progress</CardTitle>
          </CardHeader>
          <CardContent>
            <OrderProgressStepper
              status={order.status}
              entries={history.map((entry) => ({
                id: entry.id,
                fromStatus: entry.from_status,
                toStatus: entry.to_status,
                actorRole: entry.actor_role,
                reason: entry.reason,
                changedAt: entry.created_at,
              }))}
            />
          </CardContent>
        </Card>
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
