// src/features/orders/order-invoice-view.tsx
// Print-ready Indian GST Tax Invoice layout displaying sequential FY number, FSSAI, CGST/SGST & credit notes.
import { ArrowLeft, ReceiptText } from "lucide-react";
import Link from "next/link";

import { Badge, Button, Card, CardContent } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { PrintInvoiceButton } from "@/features/orders/print-invoice-button";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { OrderInvoiceViewModel } from "@/server/domains/orders/order-invoice.service";

export interface OrderInvoiceViewProps {
  readonly invoice: OrderInvoiceViewModel;
}

/** Renders the print-ready sequential GST tax invoice sheet for a paid order. */
export function OrderInvoiceView({ invoice }: OrderInvoiceViewProps) {
  return (
    <div className="bg-bg min-h-screen px-4 py-6 print:bg-white print:p-0">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Button asChild variant="outline" size="md" className="min-h-[44px]">
            <Link href={routes.customer.orderDetail(invoice.orderId)}>
              <ArrowLeft aria-hidden="true" className="size-4" />
              <span>Back to Order</span>
            </Link>
          </Button>
          <PrintInvoiceButton />
        </div>

        <Card className="overflow-hidden border print:border-neutral-300 print:shadow-none">
          <CardContent className="space-y-6 p-5 sm:p-8 print:p-6">
            <header className="border-border-subtle flex flex-col justify-between gap-4 border-b pb-5 sm:flex-row sm:items-start">
              <div className="space-y-1">
                <p className="text-primary text-xs font-bold tracking-wider uppercase">
                  {brandConfig.name}
                </p>
                <h1 className="font-display text-text-primary flex items-center gap-2 text-2xl font-bold tracking-tight">
                  <ReceiptText aria-hidden="true" className="text-primary size-5 print:hidden" />
                  <span>Tax Invoice</span>
                </h1>
                <p className="text-text-secondary text-xs">
                  Support: {brandConfig.contact.supportEmail}
                </p>
              </div>

              <div className="space-y-1 text-left text-xs sm:text-right">
                <p className="font-mono text-sm font-bold text-neutral-900">
                  Invoice No: {invoice.invoiceNumber}
                </p>
                <p className="text-text-secondary">Order Ref: {invoice.orderNumber}</p>
                <p className="text-text-secondary">Issued: {formatIstDateTime(invoice.issuedAt)}</p>
                <Badge variant="success" className="print:border-neutral-400">
                  Paid · {invoice.paymentMethodLabel}
                </Badge>
              </div>
            </header>

            <section
              aria-label="Supplier and recipient billing details"
              className="grid gap-4 text-sm sm:grid-cols-2"
            >
              <div className="border-border-subtle bg-surface-muted/40 space-y-1 rounded-[var(--radius-md)] border p-3.5">
                <p className="text-text-tertiary text-xs font-semibold tracking-wide uppercase">
                  Prepared By (Supplier Kitchen)
                </p>
                <p className="text-text-primary font-semibold">{invoice.kitchenName}</p>
                <p className="text-text-secondary text-xs">
                  FSSAI Reg No:{" "}
                  <span className="font-mono font-medium">
                    {invoice.kitchenFssaiNumber ?? "Registered Home Kitchen"}
                  </span>
                </p>
                <p className="text-text-secondary text-xs">{invoice.kitchenLocality}</p>
              </div>

              <div className="border-border-subtle bg-surface-muted/40 space-y-1 rounded-[var(--radius-md)] border p-3.5">
                <p className="text-text-tertiary text-xs font-semibold tracking-wide uppercase">
                  Billed To (Delivery Recipient)
                </p>
                <p className="text-text-primary font-semibold">{invoice.recipientName}</p>
                {invoice.deliveryLines.map((line) => (
                  <p key={line} className="text-text-secondary text-xs">
                    {line}
                  </p>
                ))}
              </div>
            </section>

            <section aria-label="Invoice line items" className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-border-subtle text-text-secondary border-b text-xs uppercase">
                    <th className="py-2.5 pr-3 font-semibold">Item</th>
                    <th className="px-2 py-2.5 text-right font-semibold">Qty</th>
                    <th className="px-2 py-2.5 text-right font-semibold">Rate</th>
                    <th className="py-2.5 pl-3 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-border-subtle divide-y tabular-nums">
                  {invoice.items.map((item) => (
                    <tr key={item.id}>
                      <td className="text-text-primary py-2.5 pr-3 font-medium">{item.name}</td>
                      <td className="text-text-secondary px-2 py-2.5 text-right">
                        {item.quantity}
                      </td>
                      <td className="text-text-secondary px-2 py-2.5 text-right">
                        {formatInrFromPaise(item.unitPricePaise)}
                      </td>
                      <td className="text-text-primary py-2.5 pl-3 text-right font-semibold">
                        {formatInrFromPaise(item.lineTotalPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section
              aria-label="Tax and total summary"
              className="border-border-subtle ml-auto max-w-sm space-y-1.5 border-t pt-4 text-sm tabular-nums"
            >
              <div className="flex justify-between">
                <span className="text-text-secondary">Food Subtotal</span>
                <span>{formatInrFromPaise(invoice.subtotalPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-secondary">Packaging Charges</span>
                <span>{formatInrFromPaise(invoice.packagingFeePaise)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-secondary">Delivery Charges</span>
                <span>{formatInrFromPaise(invoice.deliveryFeePaise)}</span>
              </div>
              {invoice.discountPaise > 0 ? (
                <div className="text-success flex justify-between">
                  <span>Promotional Discount</span>
                  <span>−{formatInrFromPaise(invoice.discountPaise)}</span>
                </div>
              ) : null}
              <div className="flex justify-between text-xs">
                <span className="text-text-secondary">
                  CGST ({String(invoice.gstBreakdown.effectiveTaxRatePct / 2)}%)
                </span>
                <span>{formatInrFromPaise(invoice.gstBreakdown.cgstPaise)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-text-secondary">
                  SGST ({String(invoice.gstBreakdown.effectiveTaxRatePct / 2)}%)
                </span>
                <span>{formatInrFromPaise(invoice.gstBreakdown.sgstPaise)}</span>
              </div>
              <div className="border-border-subtle text-text-primary flex justify-between border-t pt-2 text-base font-bold">
                <span>
                  {(invoice.walletAppliedPaise ?? 0) > 0 ? "Grand Total" : "Grand Total Paid"}
                </span>
                <span>{formatInrFromPaise(invoice.grandTotalPaise)}</span>
              </div>
              {(invoice.walletAppliedPaise ?? 0) > 0 ? (
                <>
                  <div className="text-success flex justify-between text-xs font-medium">
                    <span>Paid via {brandConfig.name} Credits</span>
                    <span>−{formatInrFromPaise(invoice.walletAppliedPaise ?? 0)}</span>
                  </div>
                  <div className="text-text-primary flex justify-between text-xs font-semibold">
                    <span>Net Paid via UPI / Gateway</span>
                    <span>
                      {formatInrFromPaise(
                        invoice.netCashPaidPaise ??
                          Math.max(0, invoice.grandTotalPaise - (invoice.walletAppliedPaise ?? 0))
                      )}
                    </span>
                  </div>
                </>
              ) : null}
            </section>

            {invoice.processedRefunds.length > 0 ? (
              <section
                aria-label="Refund credit note summary"
                className="border-success/35 bg-success-bg/40 space-y-2 rounded-[var(--radius-md)] border p-3.5 text-xs"
              >
                <p className="text-success font-semibold">
                  Credit Note / Issued Refunds ({formatInrFromPaise(invoice.totalRefundedPaise)})
                </p>
                {invoice.processedRefunds.map((ref) => (
                  <div key={ref.id} className="flex flex-wrap justify-between gap-2 tabular-nums">
                    <span className="text-text-secondary">
                      {ref.reasonNote} {ref.reference ? `(${ref.reference})` : ""}
                    </span>
                    <span className="text-text-primary font-semibold">
                      −{formatInrFromPaise(ref.amountPaise)}
                    </span>
                  </div>
                ))}
              </section>
            ) : null}

            <footer className="border-border-subtle text-text-tertiary flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-xs">
              <span>
                Payment Reference:{" "}
                <strong className="text-text-primary font-mono">
                  {invoice.maskedPaymentRef ?? "Verified"}
                </strong>
              </span>
              <span>Computer-generated tax invoice · No physical signature required</span>
            </footer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
