// src/features/subscriptions/subscribe-plan-modal.tsx
// Modal dialog for choosing a delivery address and Mon-Sat start date to initiate upfront subscription.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { PolicyConsentLinks } from "@/features/policies/policy-consent-links";
import { createIdempotencyKey } from "@/lib/utils/idempotency";
import { formatInrFromPaise } from "@/lib/utils/money";
import { createSubscriptionSchema } from "@/lib/validation";
import { createSubscriptionAction } from "@/server/actions/subscriptions.actions";

import { formatPlanCadenceLabel, getSlotCutoffPolicyText } from "./types";

import type { CustomerAddressOption, TiffinPlanCardItem } from "./types";

export interface SubscribePlanModalProps {
  readonly plan: TiffinPlanCardItem | null;
  readonly kitchenName: string;
  readonly kitchenSlug: string;
  readonly addresses: readonly CustomerAddressOption[];
  readonly isAuthenticated: boolean;
  readonly defaultStartDate: string;
  readonly maxStartDate: string;
  readonly onClose: () => void;
}

interface SubscribePlanFormProps {
  readonly plan: TiffinPlanCardItem;
  readonly kitchenName: string;
  readonly addresses: readonly CustomerAddressOption[];
  readonly defaultStartDate: string;
  readonly maxStartDate: string;
  readonly onClose: () => void;
}

function SubscribePlanForm({
  plan,
  kitchenName,
  addresses,
  defaultStartDate,
  maxStartDate,
  onClose,
}: SubscribePlanFormProps) {
  const router = useRouter();
  const initialAddr = addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? "";
  const [addressId, setAddressId] = useState(initialAddr);
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    idempotencyKeyRef.current ??= createIdempotencyKey();
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const idempotencyKey = (idempotencyKeyRef.current ??= createIdempotencyKey());
    const parsed = createSubscriptionSchema.safeParse({
      planId: plan.id,
      addressId,
      startDate,
      idempotencyKey,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? "Check your address and start date.");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const result = await createSubscriptionAction(parsed.data);
      if (!result.ok) {
        setErrorMsg(result.error.message);
        toast.error(result.error.message);
        return;
      }
      toast.success("Subscription created! Complete UPI payment to activate.");
      onClose();
      router.push(routes.customer.subscriptionDetail(result.data.subscription_id));
    } catch {
      setErrorMsg("Unable to start subscription right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border p-3 text-sm">
        <p className="text-text-primary font-semibold">
          {plan.name} · {kitchenName}
        </p>
        <p className="text-text-secondary mt-0.5 text-xs">
          Upfront total: {formatInrFromPaise(plan.pricePaise)} for {plan.mealCredits}{" "}
          {formatPlanCadenceLabel(plan.serviceDays)} {plan.mealSlot} meals
        </p>
      </div>

      {addresses.length === 0 ? (
        <div className="border-warning/30 bg-warning-bg space-y-3 rounded-[var(--radius-md)] border p-3 text-sm">
          <p className="text-text-primary font-medium">No saved delivery address found</p>
          <p className="text-text-secondary text-xs">
            Save a delivery address first so the home kitchen knows where to drop off your tiffin.
          </p>
          <Button asChild size="md" className="w-full">
            <Link href={routes.customer.addresses}>Add delivery address</Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="space-y-1.5">
            <label htmlFor="tiffin-address" className="text-text-primary text-sm font-medium">
              Delivery address
            </label>
            <Select value={addressId} onValueChange={setAddressId}>
              <SelectTrigger id="tiffin-address" aria-label="Select delivery address">
                <SelectValue placeholder="Choose a saved address" />
              </SelectTrigger>
              <SelectContent>
                {addresses.map((addr) => (
                  <SelectItem key={addr.id} value={addr.id}>
                    {addr.label} — {addr.line1} ({addr.pincode})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tiffin-start-date" className="text-text-primary text-sm font-medium">
              {plan.serviceDays === "weekdays_6d"
                ? "Start date (Sundays skip automatically)"
                : "Start date (Mon–Sun 7-day service)"}
            </label>
            <Input
              id="tiffin-start-date"
              type="date"
              min={defaultStartDate}
              max={maxStartDate}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
            <p className="text-text-secondary text-xs">
              Skip before {getSlotCutoffPolicyText(plan.mealSlot, plan.cutoffTimeIst)} · Up to{" "}
              {plan.maxSkips ?? 2} skip rollovers.
            </p>
          </div>
        </>
      )}

      {errorMsg ? (
        <p role="alert" className="text-error text-xs font-medium">
          {errorMsg}
        </p>
      ) : null}

      <PolicyConsentLinks prefixText="By subscribing, you accept our" />

      <DialogFooter>
        <Button type="button" variant="outline" size="md" onClick={onClose} disabled={submitting}>
          Cancel
        </Button>
        {addresses.length > 0 ? (
          <Button type="submit" size="md" isLoading={submitting}>
            {submitting ? "Creating plan…" : "Continue to UPI Payment"}
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}

/** Accessible modal letting customers pick delivery address + start date for a tiffin plan. */
export function SubscribePlanModal({
  plan,
  kitchenName,
  kitchenSlug,
  addresses,
  isAuthenticated,
  defaultStartDate,
  maxStartDate,
  onClose,
}: SubscribePlanModalProps) {
  const loginHref = `${routes.auth.login}?next=${encodeURIComponent(routes.public.kitchen(kitchenSlug))}`;

  return (
    <Dialog open={plan !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start tiffin subscription</DialogTitle>
          <DialogDescription>
            Choose your delivery address and starting date. Payment completes via manual UPI QR.
          </DialogDescription>
        </DialogHeader>

        {!plan ? null : !isAuthenticated ? (
          <div className="space-y-4">
            <p className="text-text-secondary text-sm">
              Sign in to subscribe to {plan.name} from {kitchenName} and manage meal skips anytime.
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" size="md" onClick={onClose}>
                Close
              </Button>
              <Button asChild size="md">
                <Link href={loginHref}>Sign in to continue</Link>
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <SubscribePlanForm
            key={plan.id}
            plan={plan}
            kitchenName={kitchenName}
            addresses={addresses}
            defaultStartDate={defaultStartDate}
            maxStartDate={maxStartDate}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
