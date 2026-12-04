// src/features/settings/notification-preference-rows.ts
// Authoritative preference toggle descriptors rendered in the Settings notification matrix.

export interface PreferenceRowDescriptor {
  readonly key:
    "inAppEnabled" | "emailEnabled" | "orderUpdates" | "subscriptionUpdates" | "marketingOptIn";
  readonly id: string;
  readonly label: string;
  readonly description: string;
}

export const PREFERENCE_ROWS: readonly PreferenceRowDescriptor[] = [
  {
    key: "inAppEnabled",
    id: "pref-in-app",
    label: "In-App Bell Alerts",
    description: "Real-time notifications inside your header inbox and order trackers.",
  },
  {
    key: "emailEnabled",
    id: "pref-email",
    label: "Email Notifications",
    description: "Order confirmations, UPI verification receipts, and refund updates via email.",
  },
  {
    key: "orderUpdates",
    id: "pref-orders",
    label: "Order Updates",
    description: "Live kitchen acceptance, cooking start, dispatch, and delivery alerts.",
  },
  {
    key: "subscriptionUpdates",
    id: "pref-subs",
    label: "Daily Tiffin Updates",
    description: "Meal schedule activations, skip rollovers, and admin review status.",
  },
  {
    key: "marketingOptIn",
    id: "pref-marketing",
    label: "Offers & Announcements (Marketing Opt-In)",
    description: "Occasional neighborhood menu launches and locality announcements.",
  },
];
