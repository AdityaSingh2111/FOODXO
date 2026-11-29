// src/lib/upi/upi-qr.ts
// Pure TypeScript NPCI UPI payment intent URI builder backed by integer paise.
import { AppError } from "@/lib/errors/app-error";
import { assertPaise } from "@/lib/utils/money";

export interface BuildUpiPaymentUriInput {
  /** Verified merchant VPA from public runtime_configs (e.g. `merchant@bank`). */
  readonly vpa: string;
  /** Optional payee display name shown inside customer UPI apps. */
  readonly payeeName?: string | null | undefined;
  /** Authoritative order payable total in integer paise. */
  readonly amountPaise: number;
  /** Optional platform order number recorded in the UPI transaction note (`tn`). */
  readonly orderNumber?: string | null | undefined;
}

/**
 * Formats an integer-paise amount to an exact 2-decimal NPCI UPI rupee string (`42000` -> `"420.00"`).
 */
export function formatUpiAmountFromPaise(amountPaise: number): string {
  const safePaise = assertPaise(amountPaise, "amountPaise");
  const wholeRupees = Math.floor(safePaise / 100);
  const remainderPaise = safePaise % 100;
  return `${String(wholeRupees)}.${String(remainderPaise).padStart(2, "0")}`;
}

/**
 * Builds a canonical `upi://pay?...` deep-link & QR payload for NPCI UPI apps.
 */
export function buildUpiPaymentUri({
  vpa,
  payeeName,
  amountPaise,
  orderNumber,
}: BuildUpiPaymentUriInput): string {
  const cleanVpa = vpa.trim();
  if (!cleanVpa) {
    throw new AppError("VALIDATION_ERROR", "Merchant UPI VPA cannot be empty.");
  }

  const amountStr = formatUpiAmountFromPaise(amountPaise);
  const cleanPayee = payeeName?.trim() || "Home Kitchen Order";
  const cleanNote = orderNumber?.trim() ? `Order ${orderNumber.trim()}` : "Home Kitchen Meal";

  const query = [
    `pa=${encodeURIComponent(cleanVpa)}`,
    `pn=${encodeURIComponent(cleanPayee)}`,
    `am=${amountStr}`,
    "cu=INR",
    `tn=${encodeURIComponent(cleanNote)}`,
  ].join("&");

  return `upi://pay?${query}`;
}
