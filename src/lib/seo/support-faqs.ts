// src/lib/seo/support-faqs.ts
// Authoritative public FAQ entries shared 1:1 between visible /support UI and FAQPage JSON-LD.
import { brandConfig } from "@/config/brand";
import { GOVERNANCE_POLICY_CONSTANTS, SLOT_GOVERNANCE_RULES } from "@/config/policies";

export interface SupportFaqEntry {
  readonly id: string;
  readonly question: string;
  readonly answerText: string;
}

const slotSummaries = SLOT_GOVERNANCE_RULES.map(
  (rule) =>
    `${rule.label}: Delivery ${rule.deliveryWindowIst}. Skip cut-off: ${rule.skipCutoffIst} (${rule.singleOrderCutoffSummary}).`
).join(" ");

/** Structured public FAQs backing both SupportFaqAccordion and Schema.org `FAQPage` JSON-LD. */
export const SUPPORT_FAQS: readonly SupportFaqEntry[] = [
  {
    id: "slot-cutoffs",
    question: "What are the meal slot delivery windows and IST cut-off times?",
    answerText: `Every kitchen cooks fresh batches immediately after each slot's IST cut-off closes: ${slotSummaries}`,
  },
  {
    id: "tiffin-skips",
    question: "How many tiffin skips and rollovers are included in a plan?",
    answerText: `Subscriptions include up to ${GOVERNANCE_POLICY_CONSTANTS.defaultMaxSkips} skip rollovers when submitted before the meal slot's IST cut-off. Delivery calendars remain valid for your plan credits plus ${GOVERNANCE_POLICY_CONSTANTS.defaultMaxSkips} rollovers and ${GOVERNANCE_POLICY_CONSTANTS.validityBufferDays} buffer days from the start date. Manage skips directly from My Tiffins.`,
  },
  {
    id: "upi-refunds",
    question: "How do payments and refunds work?",
    answerText: `Pay securely via Razorpay Standard Checkout (verified automatically) or Manual UPI fallback (submit your 12-digit UTR for admin verification before batch prep begins). Approved refunds are settled instantly to your ${brandConfig.name} Credits Wallet (never expires) or back to your original payment source / UPI within ${GOVERNANCE_POLICY_CONSTANTS.upiRefundSlaBusinessDays}. Pre-start tiffin cancellations deduct ${GOVERNANCE_POLICY_CONSTANTS.preStartFeeRuleLabel}, while kitchen cancellations carry zero penalty. Read full examples in our Refund Policy.`,
  },
  {
    id: "rider-wait",
    question: "How long does a delivery partner wait at my drop location?",
    answerText: `Delivery partners wait up to ${GOVERNANCE_POLICY_CONSTANTS.riderWaitCapMinutes} minutes at your drop pin and place at least ${GOVERNANCE_POLICY_CONSTANTS.riderWaitCallsRequired} phone calls before marking a meal undeliverable so fresh tiffins on the route stay warm for neighbouring orders.`,
  },
  {
    id: "fssai-veg",
    question: "How does kitchen FSSAI verification and Pure Veg isolation work?",
    answerText: `Every partner kitchen submits a verified ${GOVERNANCE_POLICY_CONSTANTS.fssaiDigitCount}-digit FSSAI registration, kitchen photographs, and dietary declaration on ${brandConfig.name}. Kitchens marked 100% Pure Veg commit to dedicated vegetarian cookware and ingredients. See details on Food Safety.`,
  },
] as const;
