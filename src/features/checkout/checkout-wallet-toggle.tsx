// src/features/checkout/checkout-wallet-toggle.tsx
// Accessible 48px-touch switch allowing signed-in customers to apply Platform Credits at checkout.
"use client";

import { Wallet } from "lucide-react";

import { brandConfig } from "@/config/brand";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { WalletBalanceSummary } from "@/lib/domain/wallet.types";

export interface CheckoutWalletToggleProps {
  readonly walletBalance: WalletBalanceSummary | null | undefined;
  readonly checked: boolean;
  readonly appliedPaise: number;
  readonly disabled?: boolean | undefined;
  readonly onToggle: (nextChecked: boolean) => void;
}

/** Displays available store credits and toggles FIFO credit application on checkout totals. */
export function CheckoutWalletToggle({
  walletBalance,
  checked,
  appliedPaise,
  disabled = false,
  onToggle,
}: CheckoutWalletToggleProps) {
  if (!walletBalance || !walletBalance.walletEnabled || walletBalance.availableBalancePaise <= 0) {
    return null;
  }

  return (
    <div className="border-border-subtle bg-surface-muted/50 rounded-[var(--radius-md)] border p-2.5">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={`Use ${brandConfig.name} Credits`}
        disabled={disabled}
        onClick={() => onToggle(!checked)}
        className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[var(--radius-sm)] px-1.5 py-1 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <Wallet aria-hidden="true" className="text-primary size-4 shrink-0" />
          <span className="min-w-0">
            <span className="text-text-primary block text-sm font-semibold">
              Use {brandConfig.name} Credits
            </span>
            <span className="text-text-secondary block text-xs tabular-nums">
              Available: {formatInrFromPaise(walletBalance.availableBalancePaise)}
              {checked && appliedPaise > 0 ? ` · Applying ${formatInrFromPaise(appliedPaise)}` : ""}
            </span>
          </span>
        </span>
        <span
          aria-hidden="true"
          className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
            checked ? "bg-primary justify-end" : "bg-border-strong justify-start"
          }`}
        >
          <span className="bg-surface size-5 rounded-full shadow-sm" />
        </span>
      </button>
    </div>
  );
}
