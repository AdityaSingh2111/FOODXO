// src/app/wallet/error.tsx
// Route error boundary for `/wallet` providing safe retry and navigation fallback.
"use client";

import Link from "next/link";

import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { routes } from "@/config/routes";

interface WalletErrorProps {
  readonly error: Error & { readonly digest?: string | undefined };
  readonly reset: () => void;
}

/** Handles runtime failures inside the `/wallet` passbook route cleanly. */
export default function WalletError({ reset }: WalletErrorProps) {
  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Unable to load credits wallet</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="text-text-secondary">
            We hit a temporary hiccup reading your wallet ledger. Your credits are safe.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="md" onClick={reset} className="min-h-[44px]">
              Try again
            </Button>
            <Button asChild variant="outline" size="md" className="min-h-[44px]">
              <Link href={routes.customer.orders}>Your orders</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
