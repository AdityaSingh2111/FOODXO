// src/app/orders/[id]/page.tsx
// Non-indexed authenticated customer order tracking route with hoisted UPI UTR and order progress.
import { notFound } from "next/navigation";

import { runtimeFallbackDefaults } from "@/config/defaults";
import { routes } from "@/config/routes";
import { MobileHeaderHelpLink } from "@/features/navigation/compact-mobile-header";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { OrderDetailContent } from "@/features/orders/order-detail-content";
import { OrderReviewCard } from "@/features/orders/order-review-card";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { uuidSchema } from "@/lib/validation";
import { logSafeSsrWarning } from "@/server/auth/safe-ssr-load";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { getOrderScheduleSummary } from "@/server/domains/catalog/catalog.service";
import { getCustomerOrderReview } from "@/server/domains/engagement/reviews.service";
import { getApprovedKitchenById } from "@/server/domains/kitchens/kitchens.service";
import {
  getEffectiveRuntimeConfig,
  getPublicManualUpiInstructions,
} from "@/server/domains/operations/operations.service";
import { getAuthorizedOrderDeliveryPin } from "@/server/domains/orders/delivery-pin.service";
import {
  getAuthorizedOrderDetail,
  listAuthorizedOrderHistory,
} from "@/server/domains/orders/orders.service";
import { getAuthorizedOrderPayment } from "@/server/domains/payments/payments.service";
import { getPaymentGatewayAvailability } from "@/server/domains/payments/razorpay-checkout.service";
import { listAuthorizedOrderRefunds } from "@/server/domains/payments/refunds.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

interface OrderDetailPageProps {
  params: Promise<{ id: string }>;
}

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

  const [
    history,
    payment,
    refunds,
    kitchen,
    schedule,
    effectiveConfig,
    upiInstructions,
    gateway,
    deliveryHandoverPin,
    existingReview,
  ] = await Promise.all([
    listAuthorizedOrderHistory(order.id, undefined, order).catch((err) => {
      logSafeSsrWarning("order.detail.history", err);
      return [];
    }),
    getAuthorizedOrderPayment(order.id, undefined, order).catch((err) => {
      logSafeSsrWarning("order.detail.payment", err);
      return null;
    }),
    listAuthorizedOrderRefunds(order.id, undefined, order).catch((err) => {
      logSafeSsrWarning("order.detail.refunds", err);
      return [];
    }),
    getApprovedKitchenById(order.kitchen_id).catch(() => null),
    getOrderScheduleSummary(order.schedule_id).catch(() => null),
    getEffectiveRuntimeConfig().catch(() => runtimeFallbackDefaults),
    getPublicManualUpiInstructions().catch(() => ({
      merchantVpa: null,
      merchantPayeeName: null,
    })),
    getPaymentGatewayAvailability().catch(() => ({
      razorpayAvailable: false,
      manualUpiAvailable: true,
      keyId: null,
    })),
    order.status === "out_for_delivery"
      ? getAuthorizedOrderDeliveryPin(order.id, undefined, order).catch(() => null)
      : Promise.resolve(null),
    order.status === "delivered" || order.status === "completed"
      ? getCustomerOrderReview(order.id, undefined, order).catch(() => null)
      : Promise.resolve(null),
  ]);

  const reservedRefundPaise = refunds
    .filter((entry) => entry.status !== "rejected")
    .reduce((sum, entry) => sum + entry.amount_paise, 0);
  const maxRefundablePaise = payment ? payment.amount_paise + (order.wallet_applied_paise ?? 0) : 0;
  const remainingRefundablePaise = Math.max(0, maxRefundablePaise - reservedRefundPaise);

  const canReorder =
    (order.status === "delivered" ||
      order.status === "completed" ||
      order.status === "cancelled" ||
      order.status === "expired") &&
    Boolean(kitchen?.slug) &&
    order.order_items.length > 0;

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="transactional"
      mobileHeader={{
        title: order.order_number,
        backHref: routes.customer.orders,
        backLabel: "Back to your orders",
        showAccount: false,
        rightSlot: <MobileHeaderHelpLink />,
      }}
    >
      <OrderDetailContent
        orderId={order.id}
        orderNumber={order.order_number}
        invoiceNumber={order.invoice_number}
        orderStatus={order.status}
        createdAt={order.created_at}
        subtotalPaise={order.subtotal_paise}
        packagingFeePaise={order.packaging_fee_paise}
        deliveryFeePaise={order.delivery_fee_paise}
        discountPaise={order.discount_paise}
        taxPaise={order.food_tax_paise + order.delivery_tax_paise}
        grandTotalPaise={order.grand_total_paise}
        walletAppliedPaise={order.wallet_applied_paise}
        deliveryAddressSnapshot={order.delivery_address_snapshot}
        kitchen={kitchen ? { slug: kitchen.slug, displayName: kitchen.display_name } : null}
        payment={
          payment
            ? {
                id: payment.id,
                status: payment.status,
                amountPaise: payment.amount_paise,
                submittedUtr: payment.submitted_utr,
                verificationNote: payment.verification_note,
              }
            : null
        }
        upiInstructions={upiInstructions}
        orderItems={order.order_items.map((item) => ({
          id: item.id,
          menuItemId: item.menu_item_id,
          name: item.item_name_snapshot,
          quantity: item.quantity,
          unitPricePaise: item.unit_price_paise,
          lineTotalPaise: item.line_total_paise,
        }))}
        refunds={refunds.map((refund) => ({
          id: refund.id,
          amountPaise: refund.amount_paise,
          status: refund.status,
          reasonCode: refund.reason_code,
          reasonNote: refund.reason_note,
          createdAt: refund.created_at,
        }))}
        history={history.map((entry) => ({
          id: entry.id,
          fromStatus: entry.from_status,
          toStatus: entry.to_status,
          actorRole: entry.actor_role,
          reason: entry.reason,
          changedAt: entry.created_at,
        }))}
        remainingRefundablePaise={remainingRefundablePaise}
        cancelBeforeAccept={effectiveConfig.customerCancelBeforeAccept}
        cancelCutoffMinutes={effectiveConfig.customerCancelCutoffMinutes}
        deliveryWindowStart={schedule?.delivery_window_start ?? order.created_at}
        canReorder={canReorder}
        deliveryHandoverPin={deliveryHandoverPin}
        reviewSlot={
          order.status === "delivered" || order.status === "completed" ? (
            <OrderReviewCard
              orderId={order.id}
              kitchenName={kitchen?.display_name ?? "Home kitchen"}
              initialReview={
                existingReview
                  ? {
                      id: existingReview.id,
                      rating: existingReview.rating,
                      tags: existingReview.tags,
                      comment: existingReview.comment,
                      chefReply: existingReview.chef_reply,
                    }
                  : null
              }
            />
          ) : null
        }
        paymentAvailability={{
          razorpayAvailable: gateway.razorpayAvailable,
          manualUpiAvailable: gateway.manualUpiAvailable,
        }}
      />
    </AuthenticatedMarketplaceShell>
  );
}
