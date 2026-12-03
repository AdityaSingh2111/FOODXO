// src/features/support/support-thread-messages.tsx
// Shared message timeline presentation reused across /support and /admin/support ticket threads.
import { formatIstDateTime } from "@/lib/utils/ist-format";

import type { SupportTicketMessageView } from "@/lib/domain/support.types";

export interface SupportThreadMessagesProps {
  readonly messages: readonly SupportTicketMessageView[];
}

/** Renders chronological customer/chef/admin message bubbles for a support ticket. */
export function SupportThreadMessages({ messages }: SupportThreadMessagesProps) {
  return (
    <ul className="space-y-2">
      {messages.map((msg) => (
        <li
          key={msg.id}
          className="border-border-subtle bg-surface-muted/40 rounded-[var(--radius-md)] border px-3 py-2 text-xs"
        >
          <div className="text-text-secondary mb-0.5 flex items-center justify-between font-semibold">
            <span className="uppercase">{msg.senderRole}</span>
            <span>{formatIstDateTime(msg.createdAt)}</span>
          </div>
          <p className="text-text-primary leading-relaxed">{msg.body}</p>
        </li>
      ))}
    </ul>
  );
}
