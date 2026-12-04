// src/server/domains/orders/order-invoice.service.ts
// Authorised GST tax invoice projection loading order totals, CGST/SGST splits, and FSSAI metadata.
import "server-only";

import { brandConfig } from "@/config/brand";
import { calculateGstSplit } from "@/lib/domain/settlement.engine";
import { authorize } from "@/server/auth/authorize";
import {
  getKitchenPublicInvoiceProfile,
  getLocalityById,
  getPaymentByOrderId,
  listRefundsByOrderId,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { getEffectiveRuntimeConfig } from "@/server/domains/operations/operations.service";
import { getAuthorizedOrderDetail } from "@/server/domains/orders/orders.service";

import type { GstSplitBreakdown } from "@/lib/domain/settlement.engine";
import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface InvoiceLineItem {
  readonly id: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitPricePaise: number;
  readonly packagingFeePaise: number;
  readonly lineTotalPaise: number;
}

export interface InvoiceRefundSummary {
  readonly id: string;
  readonly amountPaise: number;
  readonly status: string;
  readonly reasonNote: string;
  readonly reference: string | null;
  readonly createdAt: string;
}

export interface OrderInvoiceViewModel {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly invoiceNumber: string | null;
  readonly orderStatus: string;
  readonly issuedAt: string;
  readonly kitchenName: string;
  readonly kitchenFssaiNumber: string | null;
  readonly kitchenLocality: string;
  readonly recipientName: string;
  readonly deliveryLines: readonly string[];
  readonly items: readonly InvoiceLineItem[];
  readonly subtotalPaise: number;
  readonly packagingFeePaise: number;
  readonly deliveryFeePaise: number;
  readonly discountPaise: number;
  readonly foodTaxPaise: number;
  readonly deliveryTaxPaise: number;
  readonly gstBreakdown: GstSplitBreakdown;
  readonly grandTotalPaise: number;
  readonly walletAppliedPaise?: number | undefined;
  readonly netCashPaidPaise?: number | undefined;
  readonly paymentMethodLabel: string;
  readonly maskedPaymentRef: string | null;
  readonly paidAt: string | null;
  readonly processedRefunds: readonly InvoiceRefundSummary[];
  readonly totalRefundedPaise: number;
}

function maskRef(value: string | null | undefined): string | null {
  const clean = value?.trim();
  if (!clean) return null;
  if (clean.length <= 6) return `••••${clean.slice(-2)}`;
  return `••••${clean.slice(-6)}`;
}

function extractRecipientAddress(snapshot: unknown): {
  readonly recipientName: string;
  readonly deliveryLines: readonly string[];
} {
  const rec =
    typeof snapshot === "object" && snapshot !== null
      ? (snapshot as Record<string, unknown>) // Narrowed JSON snapshot object safely.
      : {};
  const str = (key: string): string | null =>
    typeof rec[key] === "string" && rec[key].trim().length > 0 ? rec[key].trim() : null;

  const recipientName = str("recipient_name") ?? str("recipientName") ?? "Customer";
  const line1 = str("line1");
  const line2 = str("line2");
  const landmark = str("landmark");
  const loc = str("locality_name");
  const city = str("city");
  const pincode = str("pincode");

  const lines: string[] = [];
  if (line1) lines.push(line2 ? `${line1}, ${line2}` : line1);
  if (landmark) lines.push(`Landmark: ${landmark}`);
  const tail = [loc, city, pincode].filter(Boolean).join(", ");
  if (tail) lines.push(tail);
  return { recipientName, deliveryLines: lines };
}

/**
 * Loads access-controlled GST tax invoice data for `orderId` (customer, owning chef, or aal2 admin only).
 */
export async function getAuthorizedOrderInvoice(
  orderId: string,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<OrderInvoiceViewModel> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ client: db });

  const order = await getAuthorizedOrderDetail(orderId, db);
  const svc = serviceClient ?? createServiceRoleClient();

  const [kitchenMeta, locality, payment, refunds, config] = await Promise.all([
    getKitchenPublicInvoiceProfile(svc, order.kitchen_id).catch(() => null),
    getLocalityById(db, order.locality_id).catch(() => null),
    getPaymentByOrderId(svc, order.id).catch(() => null),
    listRefundsByOrderId(svc, order.id).catch((): Tables<"refunds">[] => []),
    getEffectiveRuntimeConfig(db),
  ]);

  const totalTaxPaise = order.food_tax_paise + order.delivery_tax_paise;
  const taxableBase =
    Math.max(0, order.subtotal_paise - order.discount_paise) + order.delivery_fee_paise;
  const gstBreakdown = calculateGstSplit(totalTaxPaise, taxableBase, config.foodTaxBps);

  const address = extractRecipientAddress(order.delivery_address_snapshot);
  const localityText = locality ? `${locality.name}, ${locality.city}` : "Service Locality";
  const processedRefunds: InvoiceRefundSummary[] = refunds
    .filter((r) => r.status === "processed")
    .map((r) => ({
      id: r.id,
      amountPaise: r.amount_paise,
      status: r.status,
      reasonNote: r.reason_note,
      reference: maskRef(r.provider_refund_id ?? r.external_refund_reference),
      createdAt: r.processed_at ?? r.created_at,
    }));

  const walletAppliedPaise = order.wallet_applied_paise ?? 0;
  const netCashPaidPaise = Math.max(0, order.grand_total_paise - walletAppliedPaise);
  const isRazorpay = payment?.payment_method === "razorpay";
  const isWalletOnly =
    payment?.payment_method === "wallet_credits" ||
    (walletAppliedPaise > 0 && netCashPaidPaise === 0);
  const paymentMethodLabel = isWalletOnly
    ? `${brandConfig.name} Credits`
    : walletAppliedPaise > 0
      ? `${brandConfig.name} Credits + ${isRazorpay ? "Razorpay UPI / Card" : "Manual UPI"}`
      : isRazorpay
        ? "Razorpay UPI / Card"
        : "Manual UPI";
  const maskedPaymentRef = isWalletOnly
    ? "Wallet Settled"
    : maskRef(
        isRazorpay
          ? (payment?.razorpay_payment_id ?? payment?.razorpay_order_id)
          : payment?.submitted_utr
      );

  return {
    orderId: order.id,
    orderNumber: order.order_number,
    invoiceNumber: order.invoice_number,
    orderStatus: order.status,
    issuedAt: payment?.verified_at ?? order.created_at,
    kitchenName: kitchenMeta?.displayName ?? "Verified Home Kitchen",
    kitchenFssaiNumber: kitchenMeta?.fssaiNumber ?? null,
    kitchenLocality: localityText,
    recipientName: address.recipientName,
    deliveryLines: address.deliveryLines,
    items: order.order_items.map((item) => ({
      id: item.id,
      name: item.item_name_snapshot,
      quantity: item.quantity,
      unitPricePaise: item.unit_price_paise,
      packagingFeePaise: item.packaging_fee_paise,
      lineTotalPaise: item.line_total_paise,
    })),
    subtotalPaise: order.subtotal_paise,
    packagingFeePaise: order.packaging_fee_paise,
    deliveryFeePaise: order.delivery_fee_paise,
    discountPaise: order.discount_paise,
    foodTaxPaise: order.food_tax_paise,
    deliveryTaxPaise: order.delivery_tax_paise,
    gstBreakdown,
    grandTotalPaise: order.grand_total_paise,
    walletAppliedPaise,
    netCashPaidPaise,
    paymentMethodLabel,
    maskedPaymentRef,
    paidAt: payment?.verified_at ?? null,
    processedRefunds,
    totalRefundedPaise: processedRefunds.reduce((sum, item) => sum + item.amountPaise, 0),
  };
}
