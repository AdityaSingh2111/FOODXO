// src/features/policies/terms-view.tsx
// Plain-English Terms of Service covering 7-day everyday vs Mon-Sat plans, IST cut-offs, Pure Veg, wallet/referrals, and delivery SLA.
import { Scale } from "lucide-react";

import { brandConfig } from "@/config/brand";
import { GOVERNANCE_POLICY_CONSTANTS, SLOT_GOVERNANCE_RULES } from "@/config/policies";

import { PolicyPageLayout, PolicySectionCard } from "./policy-layout";

/** Accessible Terms of Service content driven by central policy constants and `brandConfig`. */
export function TermsPolicyView() {
  return (
    <PolicyPageLayout
      activePolicy="terms"
      badgeLabel={`${brandConfig.name} Governance`}
      headingId="terms-page-heading"
      title="Terms of Service"
      summary={`Clear marketplace terms for customers ordering fresh home-cooked meals and partner home chefs cooking on ${brandConfig.name}.`}
      icon={<Scale aria-hidden="true" className="size-3.5" />}
    >
      <PolicySectionCard title="1. Subscription Service Cadences (Mon–Sun vs. Mon–Sat)">
        <p>
          Partner kitchens choose either an <strong>Everyday (Mon–Sun)</strong> 7-day cadence or a{" "}
          <strong>Mon–Sat (6-day)</strong> cadence per tiffin plan. On Mon–Sat plans, Sundays are
          automatically skipped during schedule generation and skip rollovers.
        </p>
        <p>
          All subscriptions allow up to{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.defaultMaxSkips} skip rollovers</strong> before the
          slot&apos;s IST cut-off. To keep kitchen capacity fair and perishable prep bounded, plan
          delivery calendars remain valid through{" "}
          <strong>
            total credits + {GOVERNANCE_POLICY_CONSTANTS.defaultMaxSkips} rollovers +{" "}
            {GOVERNANCE_POLICY_CONSTANTS.validityBufferDays} calendar days
          </strong>{" "}
          from your start date.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="2. 3-Slot Delivery Windows & IST Cut-Off Times">
        <div className="border-border-subtle overflow-x-auto rounded-[var(--radius-md)] border">
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead className="bg-surface-muted text-text-primary border-border-subtle border-b text-xs uppercase">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Meal Slot</th>
                <th className="px-4 py-2.5 font-semibold">Delivery Window</th>
                <th className="px-4 py-2.5 font-semibold">Subscription Skip Cut-Off</th>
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
          Once an IST cut-off passes, fresh ingredients are committed to that batch and the meal
          cannot be skipped or rolled over.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="3. Pure Veg Mode Guarantee">
        <p>
          Turning on global <strong>Pure Veg Mode</strong> in the header restricts marketplace
          discovery strictly to kitchens verified as <strong>100% Pure Veg</strong> at onboarding.
          Mixed kitchens cooking both vegetarian and non-vegetarian dishes are hidden completely
          while Pure Veg Mode is active.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="4. Delivery Wait Protocol & Home Chef Standards">
        <p>
          Delivery partners wait up to{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.riderWaitCapMinutes} minutes</strong> at the drop pin
          and place at least{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.riderWaitCallsRequired} phone calls</strong> before
          marking an order or tiffin undeliverable due to customer unavailability.
        </p>
        <p>
          Every Home Chef partner must hold an active{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.fssaiDigitCount}-digit FSSAI registration</strong>,
          accept daily hygiene and leak-proof packaging standards, and maintain accurate slot
          capacities without unannounced substitutions.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title={`5. Payments, ${brandConfig.name} Credits Wallet & Referrals`}>
        <p>
          Orders and tiffins are payable via <strong>Razorpay Standard Checkout</strong> or Manual
          UPI fallback when enabled; payment confirmation is always verified server-side before
          kitchen preparation begins.
        </p>
        <p>
          Refunds settled into your <strong>{brandConfig.name} Credits Wallet</strong> never expire,
          whereas promotional or goodwill credits carry an explicit expiry date and are applied
          first at checkout. Referral codes may be claimed only by eligible new customers prior to
          their first paid order (self-referrals are not permitted), and rewards unlock once the
          qualifying order is delivered.
        </p>
      </PolicySectionCard>
    </PolicyPageLayout>
  );
}
