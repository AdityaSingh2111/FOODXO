// src/features/admin/admin-goodwill-credit-card.tsx
// Capped AAL2 Admin goodwill promo-credit grant panel for customer recovery on `/admin/refunds`.
"use client";

import { Gift } from "lucide-react";
import { useRef, useState } from "react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Textarea,
  toast,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { createIdempotencyKey } from "@/lib/utils/idempotency";
import { formatInrFromPaise } from "@/lib/utils/money";
import { issueGoodwillCreditSchema } from "@/lib/validation";
import { issueAdminGoodwillCreditAction } from "@/server/actions/wallet.actions";

export interface AdminGoodwillCreditCardProps {
  readonly maxGoodwillCreditPaise?: number | undefined;
  readonly promoExpiryDays?: number | undefined;
}

/** Allows AAL2-verified administrators to issue capped expiring goodwill credits cleanly. */
export function AdminGoodwillCreditCard({
  maxGoodwillCreditPaise = 200_000,
  promoExpiryDays = 180,
}: AdminGoodwillCreditCardProps) {
  const [customerId, setCustomerId] = useState("");
  const [amountRupees, setAmountRupees] = useState("");
  const [reason, setReason] = useState("");
  const [orderId, setOrderId] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idempotencyRef = useRef<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);

    const parsedAmount = Number.parseFloat(amountRupees);
    const amountPaise = Number.isFinite(parsedAmount) ? Math.round(parsedAmount * 100) : 0;
    if (amountPaise > maxGoodwillCreditPaise) {
      setErrorMsg(`Goodwill credit cannot exceed ${formatInrFromPaise(maxGoodwillCreditPaise)}.`);
      return;
    }

    const idempotencyKey = (idempotencyRef.current ??= createIdempotencyKey());
    const parsed = issueGoodwillCreditSchema.safeParse({
      customerId: customerId.trim(),
      amountPaise,
      reason: reason.trim(),
      ...(orderId.trim() ? { orderId: orderId.trim() } : {}),
      idempotencyKey,
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? "Check goodwill credit fields.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await issueAdminGoodwillCreditAction(parsed.data);
      if (!res.ok) {
        setErrorMsg(res.error.message);
        toast.error(res.error.message);
        return;
      }

      toast.success(
        `Granted ${formatInrFromPaise(res.data.amountPaise)} ${brandConfig.name} Credits.`
      );
      setCustomerId("");
      setAmountRupees("");
      setReason("");
      setOrderId("");
      idempotencyRef.current = null;
    } catch {
      setErrorMsg("Unable to grant goodwill credit right now.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="admin-goodwill-credit-heading">
      <Card>
        <CardHeader>
          <CardTitle
            id="admin-goodwill-credit-heading"
            className="flex items-center gap-2 text-base sm:text-lg"
          >
            <Gift aria-hidden="true" className="text-primary size-4" />
            <span>Issue Goodwill {brandConfig.name} Credits</span>
          </CardTitle>
          <CardDescription>
            Grant AAL2-audited promo credits (cap: {formatInrFromPaise(maxGoodwillCreditPaise)} ·{" "}
            {promoExpiryDays}-day expiry · non-withdrawable).
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {errorMsg ? (
              <p
                role="alert"
                className="border-error/35 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2 text-xs font-medium"
              >
                {errorMsg}
              </p>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="goodwill-customer-id"
                  className="text-text-primary block text-xs font-medium"
                >
                  Customer User ID (UUID)
                </label>
                <Input
                  id="goodwill-customer-id"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="goodwill-amount-inr"
                  className="text-text-primary block text-xs font-medium"
                >
                  Credit amount (₹)
                </label>
                <Input
                  id="goodwill-amount-inr"
                  inputMode="decimal"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  placeholder="e.g. 150"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="goodwill-reason"
                  className="text-text-primary block text-xs font-medium"
                >
                  Audit reason (min 5 characters)
                </label>
                <Textarea
                  id="goodwill-reason"
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Late delivery compensation or service recovery"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="goodwill-order-id"
                  className="text-text-primary block text-xs font-medium"
                >
                  Related Order ID (optional)
                </label>
                <Input
                  id="goodwill-order-id"
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  placeholder="Optional order UUID"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" size="md" isLoading={isSubmitting} className="min-h-[48px]">
                Grant Goodwill Credits
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
