// src/features/policies/food-safety-view.tsx
// Plain-English Food Safety, FSSAI verification, Pure Veg separation, and packaging standards page content.
import { ShieldCheck } from "lucide-react";

import { brandConfig } from "@/config/brand";
import { GOVERNANCE_POLICY_CONSTANTS } from "@/config/policies";
import { FOOD_SAFETY_FAQS } from "@/lib/seo/trust-faqs";

import { PolicyPageLayout, PolicySectionCard } from "./policy-layout";

/** Food Safety & FSSAI standards view consuming `brandConfig` and centralized constants. */
export function FoodSafetyView() {
  const { supportEmail, grievanceOfficerTitle, grievanceLocation, grievanceResponseSla } =
    brandConfig.contact;

  return (
    <PolicyPageLayout
      activePolicy="food-safety"
      breadcrumbLabel="Food Safety"
      badgeLabel={`${brandConfig.name} Safety & Hygiene`}
      headingId="food-safety-heading"
      title="Food Safety & Kitchen Standards"
      summary={`Every home kitchen listed on ${brandConfig.name} passes mandatory FSSAI, kitchen hygiene, and Pure Veg classification checks before accepting orders.`}
      icon={<ShieldCheck aria-hidden="true" className="size-3.5" />}
    >
      <PolicySectionCard
        title={`1. Mandatory ${GOVERNANCE_POLICY_CONSTANTS.fssaiDigitCount}-Digit FSSAI Verification`}
      >
        <p>
          No kitchen goes live without submitting a valid{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.fssaiDigitCount}-digit FSSAI</strong> registration or
          licence certificate alongside government identity proof and kitchen photos, verified
          manually by an MFA-protected administrator. Public FSSAI numbers appear directly on
          storefront cards.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="2. Strict Pure Veg vs. Mixed Kitchen Separation">
        <p>
          <strong>100% Pure Veg Kitchens</strong> pledge dedicated vegetarian cookware, oil, and
          prep counters with zero meat, poultry, fish, or eggs stored in the kitchen. Kitchens
          preparing both vegetarian and non-vegetarian dishes are clearly marked{" "}
          <strong>Mixed</strong> and are completely hidden whenever Pure Veg Mode is switched on.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="3. Leak-Proof Packaging & Fresh-Cooked Batch Pledge">
        <p>
          Every tiffin and single meal is packed in food-grade, tamper-evident, leak-proof
          containers sealed before dispatch.
        </p>
        <p>
          Kitchens prepare each Breakfast, Lunch, and Dinner batch fresh after its IST cut-off —
          never reheating or serving leftover batch food from prior days.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="4. Reporting a Hygiene or Quality Issue">
        <p>
          If a delivered meal arrives compromised, unsealed, or mismatched against dietary
          expectations, request a refund directly from your order detail page or contact our{" "}
          <strong>{grievanceOfficerTitle}</strong> ({brandConfig.communications.supportLabel}) at{" "}
          <a href={`mailto:${supportEmail}`} className="text-text-link font-medium underline">
            {supportEmail}
          </a>{" "}
          (response {grievanceResponseSla}, operating in {grievanceLocation}) so operations can
          suspend affected menus and issue a penalty-free refund review.
        </p>
      </PolicySectionCard>

      <section
        aria-labelledby="food-safety-faqs-heading"
        className="border-border-subtle bg-surface space-y-3 rounded-[var(--card-radius)] border p-4 shadow-[var(--shadow-sm)] sm:p-6"
      >
        <h2
          id="food-safety-faqs-heading"
          className="font-display text-text-primary text-lg leading-snug font-semibold tracking-tight"
        >
          Food Safety &amp; Hygiene FAQs
        </h2>
        <div className="divide-border-subtle divide-y">
          {FOOD_SAFETY_FAQS.map((faq) => (
            <div key={faq.question} className="space-y-1 py-3 first:pt-1 last:pb-1">
              <h3 className="font-display text-text-primary text-sm font-semibold sm:text-base">
                {faq.question}
              </h3>
              <p className="text-text-secondary text-xs leading-relaxed sm:text-sm">
                {faq.answerText}
              </p>
            </div>
          ))}
        </div>
      </section>
    </PolicyPageLayout>
  );
}
