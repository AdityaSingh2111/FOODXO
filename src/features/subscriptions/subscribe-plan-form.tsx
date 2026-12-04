// src/features/subscriptions/subscribe-plan-form.tsx
// Delivery address picker (preferring matching locality) and IST start-date form for tiffin subscriptions.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { PolicyConsentLinks } from "@/features/policies/policy-consent-links";
import { TiffinStartDatePicker } from "@/features/subscriptions/tiffin-start-date-picker";
import { createIdempotencyKey } from "@/lib/utils/idempotency";
import { formatInrFromPaise } from "@/lib/utils/money";
import { createSubscriptionSchema } from "@/lib/validation";
import { createSubscriptionAction } from "@/server/actions/subscriptions.actions";

import { formatPlanCadenceLabel } from "./types";

import type { CustomerAddressOption, TiffinPlanCardItem } from "./types";

export interface SubscribePlanFormProps {
  readonly plan: TiffinPlanCardItem;
  readonly kitchenName: string;
  readonly addresses: readonly CustomerAddressOption[];
  readonly kitchenLocalityId?: string | undefined;
  readonly defaultStartDate: string;
  readonly maxStartDate: string;
  readonly onClose: () => void;
}

/** Handles delivery address selection (with locality check), start date picking, and subscription creation. */
export function SubscribePlanForm({
  plan,
  kitchenName,
  addresses,
  kitchenLocalityId,
  defaultStartDate,
  maxStartDate,
  onClose,
}: SubscribePlanFormProps) {
  const router = useRouter();
  const sameLocalityAddresses = kitchenLocalityId
    ? addresses.filter((a) => !a.localityId || a.localityId === kitchenLocalityId)
    : addresses;
  const initialAddr =
    sameLocalityAddresses.find((a) => a.isDefault)?.id ??
    sameLocalityAddresses[0]?.id ??
    addresses.find((a) => a.isDefault)?.id ??
    addresses[0]?.id ??
    "";
  const [addressId, setAddressId] = useState(initialAddr);
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    idempotencyKeyRef.current ??= createIdempotencyKey();
  }, []);

  const selectedAddr = addresses.find((a) => a.id === addressId);
  const isLocalityMismatch = Boolean(
    kitchenLocalityId && selectedAddr?.localityId && selectedAddr.localityId !== kitchenLocalityId
  );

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
            <Select
              value={addressId}
              onValueChange={(next) => {
                setAddressId(next);
                if (errorMsg) setErrorMsg(null);
              }}
            >
              <SelectTrigger id="tiffin-address" aria-label="Select delivery address">
                <SelectValue placeholder="Choose a saved address" />
              </SelectTrigger>
              <SelectContent>
                {addresses.map((addr) => {
                  const differentLoc = Boolean(
                    kitchenLocalityId && addr.localityId && addr.localityId !== kitchenLocalityId
                  );
                  return (
                    <SelectItem key={addr.id} value={addr.id}>
                      {addr.label} — {addr.line1} ({addr.pincode})
                      {differentLoc ? " · Different locality" : ""}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            {isLocalityMismatch ? (
              <p role="alert" className="text-warning text-xs font-medium">
                This address is in a different locality than {kitchenName}. Subscriptions require an
                address inside the kitchen&apos;s delivery area —{" "}
                <Link href={routes.customer.addresses} className="underline">
                  add or manage addresses
                </Link>
                .
              </p>
            ) : null}
          </div>

          <TiffinStartDatePicker
            serviceDays={plan.serviceDays ?? "everyday"}
            mealSlot={plan.mealSlot}
            cutoffTimeIst={plan.cutoffTimeIst}
            maxSkips={plan.maxSkips ?? 2}
            defaultStartDate={defaultStartDate}
            maxStartDate={maxStartDate}
            value={startDate}
            onChange={setStartDate}
          />
        </>
      )}

      {errorMsg ? (
        <p role="alert" className="text-error text-xs font-medium">
          {errorMsg}
        </p>
      ) : null}

      <PolicyConsentLinks prefixText="By subscribing, you accept our" />

      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" size="md" onClick={onClose} disabled={submitting}>
          Cancel
        </Button>
        {addresses.length > 0 ? (
          <Button type="submit" size="md" isLoading={submitting}>
            {submitting ? "Creating plan…" : "Continue to UPI Payment"}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
