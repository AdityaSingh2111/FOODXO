// src/app/orders/[id]/invoice/page.tsx
// Non-indexed access-controlled printable GST Tax Invoice route (/orders/[id]/invoice).
import { ArrowLeft, Clock3 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { routes } from "@/config/routes";
import { OrderInvoiceView } from "@/features/orders/order-invoice-view";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { uuidSchema } from "@/lib/validation";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { getAuthorizedOrderInvoice } from "@/server/domains/orders/order-invoice.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

interface OrderInvoicePageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: OrderInvoicePageProps): Promise<Metadata> {
  const { id } = await params;
  return buildPageMetadata({
    title: "GST Tax Invoice",
    description: "Authorized printable GST tax invoice and payment receipt summary.",
    canonicalPath: routes.customer.orderInvoice(id),
    noIndex: true,
  });
}

/**
 * Printable GST Tax Invoice page (`/orders/[id]/invoice`), restricted to order owner,
 * kitchen owner, or `aal2` admin once payment is verified and FY `invoice_number` issued.
 */
export default async function OrderInvoicePage({ params }: OrderInvoicePageProps) {
  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }

  await requireAuthenticatedUser(routes.customer.orderInvoice(parsedId.data));

  let invoice: Awaited<ReturnType<typeof getAuthorizedOrderInvoice>>;
  try {
    invoice = await getAuthorizedOrderInvoice(parsedId.data);
  } catch {
    notFound();
  }

  if (!invoice.invoiceNumber) {
    return (
      <main className="bg-bg mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-4 py-10">
        <Card>
          <CardHeader className="space-y-2">
            <div className="bg-warning-bg text-warning flex size-10 items-center justify-center rounded-full">
              <Clock3 aria-hidden="true" className="size-5" />
            </div>
            <CardTitle className="text-lg">Tax invoice pending payment confirmation</CardTitle>
            <CardDescription>
              Sequential Financial Year invoice numbers are issued automatically once payment for{" "}
              <strong className="text-text-primary">{invoice.orderNumber}</strong> is verified.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="md" className="min-h-[44px] w-full sm:w-auto">
              <Link href={routes.customer.orderDetail(invoice.orderId)}>
                <ArrowLeft aria-hidden="true" className="size-4" />
                <span>Back to Order</span>
              </Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return <OrderInvoiceView invoice={invoice} />;
}
