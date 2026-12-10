// src/features/policies/shipping-policy-view.tsx
// Plain-English Delivery & Shipping Policy powered by centralized SLOT_GOVERNANCE_RULES and GOVERNANCE_POLICY_CONSTANTS.
import { Truck } from "lucide-react";
import Link from "next/link";

import { brandConfig } from "@/config/brand";
import { GOVERNANCE_POLICY_CONSTANTS, SLOT_GOVERNANCE_RULES } from "@/config/policies";
import { routes } from "@/config/routes";

import { PolicyPageLayout, PolicySectionCard } from "./policy-layout";

/** Delivery & Shipping Policy view consuming centralized slot windows, wait caps, and `brandConfig`. */
export function ShippingPolicyView() {
  return (
    <PolicyPageLayout
      activePolicy="shipping-policy"
      breadcrumbLabel="Delivery Policy"
      badgeLabel={`${brandConfig.name} Delivery Standards`}
      headingId="shipping-policy-heading"
      title="Delivery & Shipping Policy"
      summary={`Hyperlocal delivery coverage, scheduled Breakfast, Lunch, and Dinner windows, rider wait rules, and fresh-meal dispatch standards on ${brandConfig.name}.`}
      icon={<Truck aria-hidden="true" className="size-3.5" />}
    >
      <PolicySectionCard title="1. Hyperlocal Coverage & Pin-Code Serviceability">
        <p>
          {brandConfig.name} operates a neighbourhood-first hyperlocal delivery model. Orders and
          daily tiffin subscriptions are fulfilled only within active{" "}
          <Link href={routes.public.localities} className="text-text-link font-medium underline">
            serviceable localities
          </Link>{" "}
          and each partner kitchen&apos;s verified delivery radius so homemade food arrives fresh
          and warm.
        </p>
        <p>
          Serviceability is verified against your selected delivery address or pin code prior to
          checkout.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="2. Scheduled Meal Windows & Batch Dispatch">
        <p>
          Unlike on-demand restaurant couriers, partner home chefs cook each meal slot fresh after
          its IST batch cut-off and dispatch within fixed delivery windows:
        </p>
        <div className="border-border-subtle overflow-x-auto rounded-[var(--radius-md)] border">
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead className="bg-surface-muted text-text-primary border-border-subtle border-b text-xs uppercase">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Meal Slot</th>
                <th className="px-4 py-2.5 font-semibold">Delivery Window</th>
                <th className="px-4 py-2.5 font-semibold">Order / Skip Cut-Off</th>
              </tr>
            </thead>
            <tbody className="divide-border-subtle divide-y">
              {SLOT_GOVERNANCE_RULES.map((rule) => (
                <tr key={rule.slot}>
                  <td className="text-text-primary px-4 py-2.5 font-semibold">{rule.label}</td>
                  <td className="text-text-secondary px-4 py-2.5">{rule.deliveryWindowIst}</td>
                  <td className="text-text-primary px-4 py-2.5 font-medium">
                    {rule.skipCutoffIst}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-text-secondary text-xs">
          {SLOT_GOVERNANCE_RULES.map((r) => `${r.label}: ${r.singleOrderCutoffSummary}`).join(
            " · "
          )}
          .
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="3. Delivery Fees & Checkout Transparency">
        <p>
          Applicable delivery charges and packaging fees are calculated server-side based on your
          locality and order summary and shown clearly at checkout before payment—there are no
          post-checkout delivery surcharges.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="4. Rider Wait Protocol & Unreachable Deliveries">
        <p>
          Delivery partners wait up to{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.riderWaitCapMinutes} minutes</strong> at the drop
          location and place at least{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.riderWaitCallsRequired} phone calls</strong> before
          marking a meal undeliverable due to customer unavailability or incorrect address details.
        </p>
        <p>
          Perishable cooked meals returned or marked undeliverable after the wait protocol completes
          are not eligible for automatic credit rollovers or refunds.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="5. Tamper-Evident Packaging & Missed Deliveries">
        <p>
          Every order and daily tiffin is sealed in food-grade, leak-proof packaging before
          dispatch. If a meal is missed by the kitchen, arrives unsealed, or is damaged in transit,
          report it from your order page or via{" "}
          <Link href={routes.public.support} className="text-text-link font-medium underline">
            Help &amp; Support
          </Link>{" "}
          for priority review under our{" "}
          <Link href={routes.public.refundPolicy} className="text-text-link font-medium underline">
            Refund Policy
          </Link>{" "}
          and{" "}
          <Link href={routes.public.foodSafety} className="text-text-link font-medium underline">
            Food Safety Standards
          </Link>
          .
        </p>
      </PolicySectionCard>
    </PolicyPageLayout>
  );
}
