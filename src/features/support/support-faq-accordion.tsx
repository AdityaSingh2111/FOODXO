// src/features/support/support-faq-accordion.tsx
// Accessible disclosure FAQ accordion driven directly by src/config/policies.ts and brandConfig.
"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { brandConfig } from "@/config/brand";
import { GOVERNANCE_POLICY_CONSTANTS, SLOT_GOVERNANCE_RULES } from "@/config/policies";
import { routes } from "@/config/routes";
import { SUPPORT_FAQS } from "@/lib/seo/support-faqs";
import { useDisclosurePresence } from "@/lib/ui/use-disclosure-presence";
import { cn } from "@/lib/utils/cn";

const INLINE_FAQ_LINK_CLASS =
  "text-primary hover:text-primary-hover focus-visible:outline-focus-ring font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2";

function renderFaqAnswerById(id: string): React.ReactNode {
  switch (id) {
    case "slot-cutoffs":
      return (
        <div className="space-y-2.5">
          <p>
            Every kitchen cooks fresh batches immediately after each slot&apos;s IST cut-off closes:
          </p>
          <ul className="space-y-1.5">
            {SLOT_GOVERNANCE_RULES.map((rule) => (
              <li
                key={rule.slot}
                className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border px-3 py-2 text-xs sm:text-sm"
              >
                <span className="text-text-primary font-semibold">{rule.label}:</span> Delivery{" "}
                {rule.deliveryWindowIst}. Skip cut-off: <strong>{rule.skipCutoffIst}</strong> (
                {rule.singleOrderCutoffSummary}).
              </li>
            ))}
          </ul>
        </div>
      );
    case "tiffin-skips":
      return (
        <p>
          Subscriptions include up to{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.defaultMaxSkips} skip rollovers</strong> when
          submitted before the meal slot&apos;s IST cut-off. Delivery calendars remain valid for
          your plan credits plus {GOVERNANCE_POLICY_CONSTANTS.defaultMaxSkips} rollovers and{" "}
          {GOVERNANCE_POLICY_CONSTANTS.validityBufferDays} buffer days from the start date. Manage
          skips directly from{" "}
          <Link href={routes.customer.subscriptions} className={INLINE_FAQ_LINK_CLASS}>
            My Tiffins
          </Link>
          .
        </p>
      );
    case "upi-refunds":
      return (
        <p>
          Pay securely via Razorpay Standard Checkout (verified automatically) or Manual UPI
          fallback (submit your 12-digit UTR for admin verification before batch prep begins).
          Approved refunds are settled instantly to your {brandConfig.name} Credits Wallet (never
          expires) or back to your original payment source / UPI within{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.upiRefundSlaBusinessDays}</strong>. Pre-start tiffin
          cancellations deduct {GOVERNANCE_POLICY_CONSTANTS.preStartFeeRuleLabel}, while kitchen
          cancellations carry zero penalty. Read full examples in our{" "}
          <Link href={routes.public.refundPolicy} className={INLINE_FAQ_LINK_CLASS}>
            Refund Policy
          </Link>
          .
        </p>
      );
    case "rider-wait":
      return (
        <p>
          Delivery partners wait up to{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.riderWaitCapMinutes} minutes</strong> at your drop
          pin and place at least{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.riderWaitCallsRequired} phone calls</strong> before
          marking a meal undeliverable so fresh tiffins on the route stay warm for neighbouring
          orders.
        </p>
      );
    default:
      return (
        <p>
          Every partner kitchen submits a verified{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.fssaiDigitCount}-digit FSSAI</strong> registration,
          kitchen photographs, and dietary declaration on {brandConfig.name}. Kitchens marked{" "}
          <strong>100% Pure Veg</strong> commit to dedicated vegetarian cookware and ingredients.
          See details on{" "}
          <Link href={routes.public.foodSafety} className={INLINE_FAQ_LINK_CLASS}>
            Food Safety
          </Link>
          .
        </p>
      );
  }
}

function FaqItemRow({
  id,
  question,
  isOpen,
  triggerId,
  panelId,
  onToggle,
}: {
  readonly id: string;
  readonly question: string;
  readonly isOpen: boolean;
  readonly triggerId: string;
  readonly panelId: string;
  readonly onToggle: () => void;
}) {
  const presence = useDisclosurePresence(isOpen, 200);

  return (
    <div data-state={presence.stateAttr} className="px-4 sm:px-5">
      <h3 className="m-0">
        <button
          id={triggerId}
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
          className={cn(
            "font-display text-text-primary focus-visible:outline-focus-ring flex min-h-[var(--btn-height-md)] w-full items-center justify-between gap-3 py-3 text-left text-sm font-semibold sm:text-base",
            "hover:text-primary transition-colors duration-[var(--duration-fast)]",
            "focus-visible:outline-2 focus-visible:outline-offset-2"
          )}
        >
          <span>{question}</span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "text-text-secondary size-4 shrink-0 transition-transform duration-[var(--duration-fast)] motion-reduce:transition-none",
              isOpen && "rotate-180"
            )}
          />
        </button>
      </h3>

      <div
        id={panelId}
        role="region"
        aria-labelledby={triggerId}
        hidden={!presence.shouldRender}
        data-state={presence.stateAttr}
        aria-hidden={!isOpen || undefined}
        inert={!isOpen ? true : undefined}
        onAnimationEnd={presence.onAnimationEnd}
        className="accordion-content-motion text-text-secondary text-sm leading-relaxed"
      >
        <div className="min-h-0 overflow-hidden">
          <div className="pb-4">{renderFaqAnswerById(id)}</div>
        </div>
      </div>
    </div>
  );
}

/**
 * Interactive 44px+ accessible disclosure FAQ accordion consuming live `src/config/policies.ts` rules.
 */
export function SupportFaqAccordion() {
  const baseId = useId();
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="border-border-subtle divide-border-subtle bg-surface-raised divide-y rounded-[var(--card-radius)] border shadow-[var(--card-shadow)]">
      {SUPPORT_FAQS.map((item) => (
        <FaqItemRow
          key={item.id}
          id={item.id}
          question={item.question}
          isOpen={openId === item.id}
          triggerId={`${baseId}-trigger-${item.id}`}
          panelId={`${baseId}-panel-${item.id}`}
          onToggle={() => setOpenId((prev) => (prev === item.id ? null : item.id))}
        />
      ))}
    </div>
  );
}
