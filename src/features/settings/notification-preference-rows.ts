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
    description: "Live notifications inside your notification bell and order tracker.",
  },
  {
    key: "emailEnabled",
    id: "pref-email",
    label: "Email Notifications",
    description: "Order confirmations, payment receipts, and refund updates by email.",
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
    label: "Offers & Announcements",
    description: "Occasional neighborhood menu launches and area updates.",
  },
];
