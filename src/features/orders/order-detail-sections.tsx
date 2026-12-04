// src/features/orders/order-detail-sections.tsx
// Focused presentational sections for itemized dishes, pricing totals, delivery snapshot, and refunds.
import { MoneyDisplay } from "@/components/patterns";
import { Card, CardContent, CardHeader, CardTitle, StatusIndicator } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { StatusIndicatorProps } from "@/components/ui";
import type { ManualRefundStatus } from "@/lib/domain/state-machines";

export interface OrderItemLineView {
  readonly id: string;
  readonly menuItemId?: string | undefined;
  readonly name: string;
  readonly quantity: number;
  readonly unitPricePaise: number;
  readonly lineTotalPaise: number;
}

export interface OrderRefundItemView {
  readonly id: string;
  readonly amountPaise: number;
  readonly status: ManualRefundStatus;
  readonly reasonCode: string;
  readonly reasonNote: string;
  readonly createdAt: string;
}

export interface OrderBreakdownProps {
  readonly items: readonly OrderItemLineView[];
  readonly subtotalPaise: number;
  readonly packagingFeePaise: number;
  readonly deliveryFeePaise: number;
  readonly discountPaise: number;
  readonly taxPaise: number;
  readonly grandTotalPaise: number;
  readonly walletAppliedPaise?: number | undefined;
}

const REFUND_TONE: Record<ManualRefundStatus, NonNullable<StatusIndicatorProps["tone"]>> = {
  requested: "warning",
  approved: "info",
  processed: "success",
  rejected: "danger",
};

/**
 * Renders order items and authoritative server-calculated monetary totals.
 */
export function OrderBreakdownCard({
  items,
  subtotalPaise,
  packagingFeePaise,
  deliveryFeePaise,
  discountPaise,
  taxPaise,
  grandTotalPaise,
  walletAppliedPaise = 0,
}: OrderBreakdownProps) {
  const netPayablePaise = Math.max(0, grandTotalPaise - walletAppliedPaise);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Items &amp; payment summary</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="divide-border-subtle divide-y">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 py-2.5 first:pt-0"
            >
              <div className="min-w-0">
                <p className="text-text-primary text-sm font-semibold">{item.name}</p>
                <p className="text-text-secondary text-xs">Qty {item.quantity}</p>
              </div>
              <MoneyDisplay amountPaise={item.lineTotalPaise} size="sm" />
            </div>
          ))}
        </div>

        <div className="border-border-subtle space-y-2 border-t pt-3 text-sm">
          <div className="flex justify-between">
            <span className="text-text-secondary">Food subtotal</span>
            <MoneyDisplay amountPaise={subtotalPaise} size="sm" />
          </div>
          <div className="flex justify-between">
            <span className="text-text-secondary">Packaging</span>
            <MoneyDisplay amountPaise={packagingFeePaise} size="sm" />
          </div>
          <div className="flex justify-between">
            <span className="text-text-secondary">Delivery</span>
            <MoneyDisplay amountPaise={deliveryFeePaise} size="sm" />
          </div>
          {discountPaise > 0 ? (
            <div className="flex justify-between">
              <span className="text-text-secondary">Discount</span>
              <MoneyDisplay amountPaise={discountPaise} size="sm" tone="positive" />
            </div>
          ) : null}
          {taxPaise > 0 ? (
            <div className="flex justify-between">
              <span className="text-text-secondary">Taxes</span>
              <MoneyDisplay amountPaise={taxPaise} size="sm" />
            </div>
          ) : null}
          <div className="border-border-subtle flex items-center justify-between border-t pt-2">
            <span className="text-text-primary font-semibold">Grand total</span>
            <MoneyDisplay amountPaise={grandTotalPaise} size="lg" />
          </div>
          {walletAppliedPaise > 0 ? (
            <>
              <div className="text-success flex justify-between font-medium">
                <span>Paid via {brandConfig.name} Credits</span>
                <span className="tabular-nums">−{formatInrFromPaise(walletAppliedPaise)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-text-primary font-semibold">Net UPI / Gateway total</span>
                <MoneyDisplay amountPaise={netPayablePaise} size="md" />
              </div>
            </>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Renders immutable delivery address details recorded on the order.
 */
export function DeliverySnapshotCard({ snapshot }: { snapshot: unknown }) {
  const record =
    typeof snapshot === "object" && snapshot !== null
      ? (snapshot as Record<string, unknown>) // Safe runtime narrowing over JSON column.
      : {};

  const readField = (key: string): string | null =>
    typeof record[key] === "string" && record[key].trim().length > 0 ? record[key] : null;

  const recipientName = readField("recipient_name") ?? readField("recipientName");
  const recipientPhone = readField("recipient_phone") ?? readField("recipientPhone");
  const line1 = readField("line1");
  const line2 = readField("line2");
  const landmark = readField("landmark");
  const pincode = readField("pincode");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Delivering to</CardTitle>
      </CardHeader>
      <CardContent className="text-text-secondary space-y-1 text-sm">
        {recipientName ? (
          <p className="text-text-primary font-medium">
            {recipientName}
            {recipientPhone ? ` · ${recipientPhone}` : ""}
          </p>
        ) : null}
        {line1 ? (
          <p>
            {line1}
            {line2 ? `, ${line2}` : ""}
          </p>
        ) : (
          <p>Address snapshot recorded for this order.</p>
        )}
        {landmark || pincode ? (
          <p>
            {landmark ? `Landmark: ${landmark}` : ""}
            {landmark && pincode ? " · " : ""}
            {pincode ?? ""}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/**
 * Lists manual refund entries associated with this order.
 */
export function OrderRefundsCard({ refunds }: { refunds: readonly OrderRefundItemView[] }) {
  if (refunds.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Refund history</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {refunds.map((refund) => (
          <div
            key={refund.id}
            className="border-border-subtle flex flex-wrap items-start justify-between gap-2 rounded-[var(--radius-md)] border p-3 text-sm"
          >
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <MoneyDisplay amountPaise={refund.amountPaise} size="sm" />
                <StatusIndicator label={refund.status} tone={REFUND_TONE[refund.status]} />
              </div>
              <p className="text-text-secondary text-xs">{refund.reasonNote}</p>
              <p className="text-text-tertiary text-xs">{formatIstDateTime(refund.createdAt)}</p>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
