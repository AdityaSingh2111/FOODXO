// src/features/admin/subscription-refund-calculator.tsx
// Interactive AAL2 Admin Pro-Rata Subscription Cancellation Refund Calculator & execution panel.
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle, toast } from "@/components/ui";
import {
  calculateProRataSubscriptionRefund,
  type SubscriptionRefundMode,
} from "@/lib/subscriptions/prorata-refund";
import { cn } from "@/lib/utils/cn";
import { formatInrFromPaise } from "@/lib/utils/money";
import { cancelSubscriptionAdminSchema } from "@/lib/validation";
import { cancelSubscriptionWithRefundAction } from "@/server/actions/refunds.actions";

import { RefundBreakdownCard } from "./refund-breakdown-card";
import { RefundCalculatorInputs } from "./refund-calculator-inputs";

import type { AdminCancellableSubscriptionView } from "./admin-ops.types";
import type { RefundDestination } from "@/lib/domain/wallet.types";

export interface SubscriptionRefundCalculatorProps {
  readonly initialSubscriptions: readonly AdminCancellableSubscriptionView[];
}

function parsePositiveRupeesToPaise(raw: string, fallbackPaise: number): number {
  const num = Number.parseFloat(raw);
  if (!Number.isFinite(num) || num < 0) return fallbackPaise;
  return Math.round(num * 100);
}

/** Interactive AAL2 admin calculator for subscription cancellations and pro-rata UPI refunds. */
export function SubscriptionRefundCalculator({
  initialSubscriptions,
}: SubscriptionRefundCalculatorProps) {
  const router = useRouter();
  const [subscriptions, setSubscriptions] =
    useState<readonly AdminCancellableSubscriptionView[]>(initialSubscriptions);
  const [isManualMode, setIsManualMode] = useState(initialSubscriptions.length === 0);
  const [selectedId, setSelectedId] = useState(initialSubscriptions[0]?.id ?? "");
  const [mode, setMode] = useState<SubscriptionRefundMode>("mid_plan_customer");

  const activeSub = subscriptions.find((sub) => sub.id === selectedId) ?? subscriptions[0] ?? null;
  const defaultRateRupees = activeSub
    ? String(Math.round(activeSub.defaultSingleMealRatePaise / 100))
    : "150";

  const [singleRateOverride, setSingleRateOverride] = useState<string | null>(null);
  const [manualPaidRupees, setManualPaidRupees] = useState("910");
  const [manualTotalCredits, setManualTotalCredits] = useState("7");
  const [manualConsumedMeals, setManualConsumedMeals] = useState("2");
  const [adminNote, setAdminNote] = useState("");
  const [destination, setDestination] = useState<RefundDestination>("original_source");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveRateStr = singleRateOverride ?? defaultRateRupees;
  const parsedRatePaise = parsePositiveRupeesToPaise(
    effectiveRateStr,
    activeSub?.defaultSingleMealRatePaise ?? 15000
  );

  const manualCreditsInt = Math.max(1, Number.parseInt(manualTotalCredits, 10) || 7);
  const manualConsumedInt = Math.min(
    manualCreditsInt,
    Math.max(0, Number.parseInt(manualConsumedMeals, 10) || 0)
  );
  const manualRemainingInt = Math.max(0, manualCreditsInt - manualConsumedInt);
  const manualPaidPaise = parsePositiveRupeesToPaise(manualPaidRupees, 91000);

  const calculation = calculateProRataSubscriptionRefund(
    isManualMode || !activeSub
      ? {
          mode,
          totalPaidPaise: manualPaidPaise,
          totalCredits: manualCreditsInt,
          consumedMeals: manualConsumedInt,
          remainingMeals: manualRemainingInt,
          singleMealRatePaise: parsedRatePaise,
        }
      : {
          mode,
          totalPaidPaise: activeSub.totalPaise,
          totalCredits: activeSub.totalCredits,
          consumedMeals: activeSub.consumedMeals,
          remainingMeals: activeSub.remainingMeals,
          singleMealRatePaise: parsedRatePaise,
        }
  );

  function handleRequestConfirm() {
    if (!activeSub) return;
    const check = cancelSubscriptionAdminSchema.safeParse({
      subscriptionId: activeSub.id,
      mode,
      singleMealRatePaise: parsedRatePaise,
      ...(destination === "wallet_credits" ? { destination } : {}),
      note: adminNote,
    });
    if (!check.success) {
      setErrorMsg(check.error.issues[0]?.message ?? "Enter an admin note (at least 3 characters).");
      return;
    }
    setErrorMsg(null);
    setConfirmOpen(true);
  }

  async function handleExecuteCancel() {
    if (!activeSub) return;
    const parsed = cancelSubscriptionAdminSchema.safeParse({
      subscriptionId: activeSub.id,
      mode,
      singleMealRatePaise: parsedRatePaise,
      ...(destination === "wallet_credits" ? { destination } : {}),
      note: adminNote,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? "Invalid cancellation details.");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await cancelSubscriptionWithRefundAction(parsed.data);
      if (!res.ok) {
        setErrorMsg(res.error.message);
        toast.error(res.error.message);
        return;
      }

      toast.success(
        `Cancelled ${res.data.subscription_number}. Refund ${formatInrFromPaise(res.data.refund_paise)}${res.data.gatewayRefund?.providerRefundId ? ` (Razorpay ${res.data.gatewayRefund.providerRefundId})` : ""} recorded.`
      );
      const remainingList = subscriptions.filter((item) => item.id !== activeSub.id);
      setSubscriptions(remainingList);
      setSelectedId(remainingList[0]?.id ?? "");
      setSingleRateOverride(null);
      setAdminNote("");
      setConfirmOpen(false);
      router.refresh();
    } catch {
      setErrorMsg("Unable to cancel subscription right now.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="subscription-refund-calc-heading" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="subscription-refund-calc-heading"
            className="font-display text-text-primary text-xl font-bold sm:text-2xl"
          >
            Pro-Rata Subscription Cancellation Refund Calculator
          </h2>
          <p className="text-text-secondary text-sm">
            Deterministic AAL2-protected calculation across Pre-Start, Mid-Plan Customer, and
            Kitchen Failure cancellations.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={isManualMode}
          onClick={() => {
            setIsManualMode((prev) => !prev);
            setConfirmOpen(false);
            setErrorMsg(null);
          }}
          className={cn(
            "focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center gap-2 rounded-[var(--badge-radius)] border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
            isManualMode
              ? "border-primary bg-primary-subtle text-primary font-semibold"
              : "border-border bg-bg text-text-secondary hover:bg-surface-muted"
          )}
        >
          <span>Manual Estimate</span>
        </button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {isManualMode ? "Manual Ad-Hoc Estimate" : "Customer Subscription Selection"}
          </CardTitle>
          <CardDescription>
            {isManualMode
              ? "Simulate custom refund math without altering any customer subscription."
              : "Pick an active or awaiting subscription to auto-populate credits, deliveries, and single-meal rate."}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <RefundCalculatorInputs
            isManualMode={isManualMode}
            subscriptions={subscriptions}
            activeSub={activeSub}
            mode={mode}
            effectiveRateStr={effectiveRateStr}
            manualPaidRupees={manualPaidRupees}
            manualTotalCredits={manualTotalCredits}
            manualConsumedMeals={manualConsumedMeals}
            onSubscriptionChange={(nextId) => {
              setSelectedId(nextId);
              setSingleRateOverride(null);
              setConfirmOpen(false);
              setErrorMsg(null);
            }}
            onModeChange={(nextMode) => {
              setMode(nextMode);
              setConfirmOpen(false);
            }}
            onSingleRateChange={setSingleRateOverride}
            onManualPaidChange={setManualPaidRupees}
            onManualCreditsChange={setManualTotalCredits}
            onManualConsumedChange={setManualConsumedMeals}
          />

          <RefundBreakdownCard
            calculation={calculation}
            isManualMode={isManualMode}
            hasSelectedSubscription={Boolean(activeSub)}
            subscriptionLabel={activeSub?.subscriptionNumber ?? null}
            adminNote={adminNote}
            destination={destination}
            confirmOpen={confirmOpen}
            submitting={submitting}
            errorMsg={errorMsg}
            onAdminNoteChange={setAdminNote}
            onDestinationChange={setDestination}
            onRequestConfirm={handleRequestConfirm}
            onCancelConfirm={() => setConfirmOpen(false)}
            onExecuteCancel={() => void handleExecuteCancel()}
          />
        </CardContent>
      </Card>
    </section>
  );
}
