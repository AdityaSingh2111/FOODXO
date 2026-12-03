// src/lib/domain/support.types.ts
// Pure client-safe contracts, category labels, and status metadata for /support and /admin/support.

export const SUPPORT_CATEGORIES = [
  "order_delay",
  "food_quality",
  "missing_item",
  "payment_refund",
  "tiffin_schedule",
  "account_other",
] as const;

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export const SUPPORT_STATUSES = ["open", "in_progress", "resolved", "closed"] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export const SUPPORT_PRIORITIES = ["normal", "high", "urgent"] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];

export const SUPPORT_CATEGORY_LABELS: Readonly<Record<SupportCategory, string>> = {
  order_delay: "Order delay / late dispatch",
  food_quality: "Food quality or packaging",
  missing_item: "Missing or wrong dish",
  payment_refund: "Payment or refund dispute",
  tiffin_schedule: "Tiffin schedule or skip issue",
  account_other: "Account or other query",
};

export const SUPPORT_STATUS_META: Readonly<
  Record<
    SupportStatus,
    { readonly label: string; readonly tone: "warning" | "accent" | "success" | "neutral" }
  >
> = {
  open: { label: "Open", tone: "warning" },
  in_progress: { label: "In Progress", tone: "accent" },
  resolved: { label: "Resolved", tone: "success" },
  closed: { label: "Closed", tone: "neutral" },
};

export interface SupportLinkOptionView {
  readonly id: string;
  readonly type: "order" | "subscription";
  readonly referenceNumber: string;
  readonly label: string;
}

export interface SupportTicketMessageView {
  readonly id: string;
  readonly senderRole: "customer" | "chef" | "admin";
  readonly body: string;
  readonly createdAt: string;
}

export interface SupportTicketView {
  readonly id: string;
  readonly ticketNumber: string;
  readonly category: SupportCategory;
  readonly subject: string;
  readonly description: string;
  readonly status: SupportStatus;
  readonly priority: SupportPriority;
  readonly orderId: string | null;
  readonly orderNumber: string | null;
  readonly subscriptionId: string | null;
  readonly subscriptionNumber: string | null;
  readonly slaDueAt: string;
  readonly resolvedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: readonly SupportTicketMessageView[];
}

export interface AdminSupportTicketView extends SupportTicketView {
  readonly userId: string;
  readonly customerName: string;
}

export interface SupportDeskContextView {
  readonly linkOptions: readonly SupportLinkOptionView[];
  readonly tickets: readonly SupportTicketView[];
}
