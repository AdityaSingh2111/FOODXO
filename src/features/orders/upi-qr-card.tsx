// src/features/orders/upi-qr-card.tsx
// Renders Stage-1 merchant UPI summary, local ISO/IEC 18004 SVG QR code, copy ID, and UPI deep link.
"use client";

import { Check, Copy, ExternalLink, QrCode } from "lucide-react";
import { useMemo, useState } from "react";

import { MoneyDisplay } from "@/components/patterns";
import { Button } from "@/components/ui";
import { encodeQrMatrix } from "@/lib/upi/qr-matrix";
import { buildUpiPaymentUri } from "@/lib/upi/upi-qr";
import { formatInrFromPaise } from "@/lib/utils/money";
import { useIsBelowSmViewport } from "@/lib/utils/viewport";

export interface UpiQrCardProps {
  /** Authoritative order payable total in integer paise. */
  readonly amountPaise: number;
  /** Verified merchant VPA from public runtime_configs (`null` triggers fallback copy). */
  readonly merchantVpa?: string | null | undefined;
  /** Verified merchant payee display name. */
  readonly merchantPayeeName?: string | null | undefined;
  /** Platform order reference shown in UPI app note (`tn`). */
  readonly orderNumber?: string | null | undefined;
  /** Whether copy confirmation feedback is currently active. */
  readonly copiedVpa: boolean;
  /** Copies merchant VPA cleanly via clipboard API. */
  readonly onCopyVpa: () => void;
}

function buildQrSvgPath(modules: readonly (readonly boolean[])[], quietZone: number): string {
  const parts: string[] = [];
  for (let r = 0; r < modules.length; r += 1) {
    const row = modules[r];
    if (!row) continue;
    for (let c = 0; c < row.length; c += 1) {
      if (row[c]) {
        parts.push(`M${String(c + quietZone)} ${String(r + quietZone)}h1v1h-1z`);
      }
    }
  }
  return parts.join("");
}

/**
 * Displays payable amount, optional local SVG UPI QR code, copyable VPA, and UPI app deep link.
 */
export function UpiQrCard({
  amountPaise,
  merchantVpa,
  merchantPayeeName,
  orderNumber,
  copiedVpa,
  onCopyVpa,
}: UpiQrCardProps) {
  const isBelowSm = useIsBelowSmViewport();
  const [showQrOnMobile, setShowQrOnMobile] = useState(false);

  const qrPayload = useMemo(() => {
    if (!merchantVpa?.trim()) {
      return null;
    }
    try {
      const uri = buildUpiPaymentUri({
        vpa: merchantVpa,
        payeeName: merchantPayeeName,
        amountPaise,
        orderNumber,
      });
      const matrix = encodeQrMatrix(uri);
      return {
        uri,
        size: matrix.size,
        pathData: buildQrSvgPath(matrix.modules, 2),
      };
    } catch {
      return null;
    }
  }, [amountPaise, merchantPayeeName, merchantVpa, orderNumber]);

  const qrSvg = qrPayload ? (
    <div className="border-border-subtle bg-bg text-text-primary inline-flex shrink-0 self-start rounded-[var(--radius-lg)] border p-2.5 shadow-xs">
      <svg
        role="img"
        aria-label="UPI Payment QR Code"
        viewBox={`0 0 ${String(qrPayload.size + 4)} ${String(qrPayload.size + 4)}`}
        className="size-36 sm:size-40"
        shapeRendering="crispEdges"
      >
        <path d={qrPayload.pathData} fill="currentColor" />
      </svg>
    </div>
  ) : null;

  return (
    <div className="border-border-subtle bg-surface space-y-4 rounded-[var(--radius-lg)] border p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-text-secondary font-medium">Exact amount to pay</span>
        <MoneyDisplay amountPaise={amountPaise} size="lg" />
      </div>

      {merchantVpa && qrPayload ? (
        isBelowSm ? (
          <div className="border-border-subtle space-y-3 border-t pt-4">
            <Button asChild variant="primary" size="lg" className="w-full">
              <a href={qrPayload.uri}>
                <ExternalLink aria-hidden="true" className="size-4" />
                <span>Pay {formatInrFromPaise(amountPaise)} via UPI App</span>
              </a>
            </Button>

            <div className="border-border-subtle bg-surface-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border px-3 py-2">
              <div className="min-w-0">
                <p className="text-text-secondary text-[11px]">UPI ID</p>
                <p className="text-text-primary font-mono text-xs font-semibold break-all">
                  {merchantVpa}
                  {merchantPayeeName ? ` (${merchantPayeeName})` : ""}
                </p>
              </div>
              <Button type="button" variant="outline" size="md" onClick={onCopyVpa}>
                {copiedVpa ? (
                  <Check aria-hidden="true" className="size-4" />
                ) : (
                  <Copy aria-hidden="true" className="size-4" />
                )}
                <span>{copiedVpa ? "Copied" : "Copy UPI ID"}</span>
              </Button>
            </div>

            <button
              type="button"
              aria-expanded={showQrOnMobile}
              onClick={() => setShowQrOnMobile((prev) => !prev)}
              className="text-brand-primary border-border-subtle hover:bg-surface-muted/50 flex min-h-[var(--control-hit-size)] w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border px-3 text-xs font-semibold"
            >
              <span>
                {showQrOnMobile ? "Hide QR code" : "Show QR code (scan from another phone)"}
              </span>
              <QrCode aria-hidden="true" className="size-4 shrink-0" />
            </button>

            {showQrOnMobile ? <div className="flex justify-center pt-1">{qrSvg}</div> : null}
          </div>
        ) : (
          <div className="border-border-subtle flex flex-col gap-4 border-t pt-4 sm:flex-row sm:items-center">
            {qrSvg}

            <div className="min-w-0 flex-1 space-y-3">
              <div className="space-y-0.5">
                <p className="text-text-secondary text-xs">
                  Scan with GPay, PhonePe, or Paytm — or pay to UPI ID
                </p>
                <p className="text-text-primary font-mono text-sm font-semibold break-all">
                  {merchantVpa}
                  {merchantPayeeName ? ` (${merchantPayeeName})` : ""}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="md" onClick={onCopyVpa}>
                  {copiedVpa ? (
                    <Check aria-hidden="true" className="size-4" />
                  ) : (
                    <Copy aria-hidden="true" className="size-4" />
                  )}
                  <span>{copiedVpa ? "Copied" : "Copy UPI ID"}</span>
                </Button>

                <Button asChild variant="secondary" size="md">
                  <a href={qrPayload.uri}>
                    <ExternalLink aria-hidden="true" className="size-4" />
                    <span>Pay via UPI App</span>
                  </a>
                </Button>
              </div>
            </div>
          </div>
        )
      ) : (
        <p className="text-text-secondary text-xs">
          Complete the transfer using the official merchant UPI payee instructions provided for your
          neighbourhood desk, then record the 12-digit UTR reference below.
        </p>
      )}
    </div>
  );
}
