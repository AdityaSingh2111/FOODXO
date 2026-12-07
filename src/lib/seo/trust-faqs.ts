// src/lib/seo/trust-faqs.ts
// Authoritative public FAQ entries shared 1:1 between /partner, /food-safety UI sections and FAQPage JSON-LD.
import { brandConfig } from "@/config/brand";
import { GOVERNANCE_POLICY_CONSTANTS, SLOT_GOVERNANCE_RULES } from "@/config/policies";

import type { FaqJsonLdItem } from "@/lib/seo/structured-data-hubs";

const batchScheduleText = SLOT_GOVERNANCE_RULES.map(
  (rule) =>
    `${rule.label} (${rule.deliveryWindowIst}, single-order ${rule.singleOrderCutoffSummary})`
).join("; ");

/**
 * Visible & JSON-LD FAQs rendered 1:1 on `/partner` covering payouts, FSSAI onboarding, batch cutoffs, and packaging.
 */
export const PARTNER_FAQS: readonly FaqJsonLdItem[] = [
  {
    question: `How does home chef earnings and payout settlement work on ${brandConfig.name}?`,
    answerText: `Verified chefs earn transparent, zero-surge per-meal and tiffin payouts settled on a recurring payout schedule into their verified bank account, with itemized order and subscription ledgers in the Chef Portal.`,
  },
  {
    question: `Do I need an FSSAI license for home tiffin business registration?`,
    answerText: `Yes. Every applicant completes ${GOVERNANCE_POLICY_CONSTANTS.fssaiDigitCount}-digit FSSAI home chef onboarding (Basic Registration or State/Central License tied to your kitchen address) plus identity proof and workspace verification photos before going live.`,
  },
  {
    question: "How do batch prep cutoffs help me cook zero-waste homemade meals?",
    answerText: `Pre-orders and daily tiffin skips lock before each meal window closes (${batchScheduleText}), giving you an exact morning Daily Batch Prep Sheet before lighting your stove.`,
  },
  {
    question: "What packaging is required to sell homemade food from home?",
    answerText: `Meals must be packed hot and fresh in food-grade, leak-proof, tamper-evident containers labelled clearly for the customer's slot.`,
  },
] as const;

/**
 * Visible & JSON-LD FAQs rendered 1:1 on `/food-safety` covering FSSAI verification, Pure Veg isolation, and packaging.
 */
export const FOOD_SAFETY_FAQS: readonly FaqJsonLdItem[] = [
  {
    question: `How does ${brandConfig.name} verify ${GOVERNANCE_POLICY_CONSTANTS.fssaiDigitCount}-digit FSSAI registrations?`,
    answerText: `Every partner kitchen submits an active ${GOVERNANCE_POLICY_CONSTANTS.fssaiDigitCount}-digit FSSAI registration or license document, government ID, and kitchen workspace photographs reviewed manually by an MFA-protected administrator before listing.`,
  },
  {
    question: "How is Pure Veg kitchen isolation enforced?",
    answerText: `Kitchens displaying the 100% Pure Veg badge pledge dedicated vegetarian cookware, utensils, cooking oil, and prep surfaces with zero meat, poultry, fish, or eggs stored or cooked on the premises.`,
  },
  {
    question: "How are meals sealed and kept fresh during delivery?",
    answerText: `Home chefs cook each Breakfast, Lunch, and Dinner slot fresh to order after IST cut-offs — never reheating leftover batches — and pack food in leak-proof, tamper-evident containers.`,
  },
  {
    question: "How do I report a food quality or packaging concern?",
    answerText: `Report any unsealed or compromised meal directly from your order detail page or email ${brandConfig.contact.supportEmail} (${brandConfig.contact.grievanceResponseSla}) for immediate quality review and refund support.`,
  },
] as const;
