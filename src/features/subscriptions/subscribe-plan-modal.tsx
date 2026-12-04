// src/features/subscriptions/subscribe-plan-modal.tsx
// Modal dialog for choosing a delivery address and start date to initiate upfront tiffin payment.
"use client";

import Link from "next/link";

import { Button, ResponsiveModal } from "@/components/ui";
import { routes } from "@/config/routes";
import { SubscribePlanForm } from "@/features/subscriptions/subscribe-plan-form";

import type { CustomerAddressOption, TiffinPlanCardItem } from "./types";

export interface SubscribePlanModalProps {
  readonly plan: TiffinPlanCardItem | null;
  readonly kitchenName: string;
  readonly kitchenSlug: string;
  readonly addresses: readonly CustomerAddressOption[];
  readonly kitchenLocalityId?: string | undefined;
  readonly isAuthenticated: boolean;
  readonly defaultStartDate: string;
  readonly maxStartDate: string;
  readonly onClose: () => void;
}

/** Accessible modal letting customers pick delivery address + start date for a tiffin plan. */
export function SubscribePlanModal({
  plan,
  kitchenName,
  kitchenSlug,
  addresses,
  kitchenLocalityId,
  isAuthenticated,
  defaultStartDate,
  maxStartDate,
  onClose,
}: SubscribePlanModalProps) {
  const loginHref = `${routes.auth.login}?next=${encodeURIComponent(routes.public.kitchen(kitchenSlug))}`;

  return (
    <ResponsiveModal
      open={plan !== null}
      onOpenChange={(open) => (!open ? onClose() : undefined)}
      title="Start tiffin subscription"
      description="Choose your delivery address and starting date to continue to UPI payment."
    >
      {!plan ? null : !isAuthenticated ? (
        <div className="space-y-4">
          <p className="text-text-secondary text-sm">
            Sign in to subscribe to {plan.name} from {kitchenName} and manage meal skips anytime.
          </p>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" size="md" onClick={onClose}>
              Close
            </Button>
            <Button asChild size="md">
              <Link href={loginHref}>Sign in to continue</Link>
            </Button>
          </div>
        </div>
      ) : (
        <SubscribePlanForm
          key={plan.id}
          plan={plan}
          kitchenName={kitchenName}
          addresses={addresses}
          kitchenLocalityId={kitchenLocalityId}
          defaultStartDate={defaultStartDate}
          maxStartDate={maxStartDate}
          onClose={onClose}
        />
      )}
    </ResponsiveModal>
  );
}
