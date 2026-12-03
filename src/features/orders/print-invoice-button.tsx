// src/features/orders/print-invoice-button.tsx
// Accessible client-side print / save PDF button for GST tax invoice pages.
"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui";

/** Triggers the browser's print dialog cleanly for saving or printing the GST invoice sheet. */
export function PrintInvoiceButton() {
  return (
    <Button
      type="button"
      size="md"
      onClick={() => window.print()}
      className="min-h-[44px] print:hidden"
    >
      <Printer aria-hidden="true" className="size-4" />
      <span>Print / Save PDF</span>
    </Button>
  );
}
