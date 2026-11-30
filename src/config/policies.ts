// src/config/policies.ts
// Authoritative governance, IST cut-off, delivery wait, and pro-rata refund policy constants.

export interface SlotGovernanceRule {
  readonly slot: "breakfast" | "lunch" | "dinner";
  readonly label: string;
  readonly deliveryWindowIst: string;
  readonly skipCutoffIst: string;
  readonly singleOrderCutoffSummary: string;
}

export const SLOT_GOVERNANCE_RULES: readonly SlotGovernanceRule[] = [
  {
    slot: "breakfast",
    label: "Breakfast",
    deliveryWindowIst: "7:30 AM – 9:00 AM IST",
    skipCutoffIst: "8:00 PM IST prior day",
    singleOrderCutoffSummary: "Closes evening before preparation",
  },
  {
    slot: "lunch",
    label: "Lunch",
    deliveryWindowIst: "12:00 PM – 1:30 PM IST",
    skipCutoffIst: "9:00 AM IST same day",
    singleOrderCutoffSummary: "Closes before morning batch prep (~9:00 AM IST)",
  },
  {
    slot: "dinner",
    label: "Dinner",
    deliveryWindowIst: "7:30 PM – 9:00 PM IST",
    skipCutoffIst: "4:00 PM IST same day",
    singleOrderCutoffSummary: "Closes before evening batch prep (~4:00 PM IST)",
  },
] as const;

export const GOVERNANCE_POLICY_CONSTANTS = {
  preStartMinFeePaise: 2500,
  preStartFeePercent: 2,
  preStartFeeRuleLabel: "₹25 or 2% of plan total (whichever is higher)",
  defaultMaxSkips: 2,
  validityBufferDays: 4,
  riderWaitCapMinutes: 10,
  riderWaitCallsRequired: 2,
  upiRefundSlaBusinessDays: "3–5 business days",
  fssaiDigitCount: 14,
} as const;
