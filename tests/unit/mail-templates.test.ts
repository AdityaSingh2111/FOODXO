// tests/unit/mail-templates.test.ts
// Regression tests verifying all 7 new/fixed email templates and Brevo->Resend runtime failover.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { brandConfig } from "@/config/brand";
import { sendTransactionalEmail } from "@/server/adapters/notifications/email-provider";
import { buildEmailContent } from "@/server/adapters/notifications/templates";

describe("PROMPT 34-MAIL-A email templates & runtime Brevo->Resend failover", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("renders all 7 fixed/new email templates accurately without 'Order your order' regressions", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://foodxo.in");

    const support = buildEmailContent("support_ticket_reply", {
      ticket_number: "SUP-20261206-1234",
      body: "We issued a replacement credit to your account.",
    });
    expect(support.subject).toContain("Support Reply — SUP-20261206-1234");
    expect(support.html).toContain("We issued a replacement credit");
    expect(support.subject).not.toContain("Order your order");

    const subCancel = buildEmailContent("subscription_cancelled", {
      subscription_number: "SUB-101",
      body: "Cancelled per admin review with pro-rata refund.",
    });
    expect(subCancel.subject).toContain("Tiffin Cancelled — SUB-101");
    expect(subCancel.subject).not.toContain("Rejected");

    const vacExt = buildEmailContent("subscription_vacation_extended", {
      subscription_number: "SUB-102",
      kitchen_name: "Asha Kitchen",
      extended_until: "15 Dec 2026",
    });
    expect(vacExt.subject).toContain("Tiffin Schedule Extended — SUB-102");
    expect(vacExt.subject).not.toContain("Activated");
    expect(vacExt.text).toContain("15 Dec 2026");

    const walletOrd = buildEmailContent("order_wallet_confirmed", {
      order_number: "ORD-777",
      amount_paise: 24900,
    });
    expect(walletOrd.subject).toContain("Order Confirmed — ORD-777");
    expect(walletOrd.text).not.toContain("Complete payment to send it");
    expect(walletOrd.text).toContain("Credits");

    const slaCancel = buildEmailContent("order_sla_cancelled", {
      order_number: "ORD-888",
    });
    expect(slaCancel.subject).toContain("Order Auto-Cancelled — ORD-888");
    expect(slaCancel.text).toContain("auto-cancelled");

    const walletRefund = buildEmailContent("refund_updated", {
      reference_number: "ORD-999",
      amount_paise: 15000,
    });
    expect(walletRefund.subject).toContain("Instant Refund Credited — ORD-999");
    expect(walletRefund.html).toContain("https://foodxo.in/wallet");

    const payout = buildEmailContent("chef_payout_settled", {
      net_payout_paise: 125000,
      utr_reference: "UTR123456",
    });
    expect(payout.subject).toContain("Payout Settled");
    expect(payout.html).toContain("https://foodxo.in/chef/payouts");
    expect(payout.text).toContain("UTR123456");

    const subRefund = buildEmailContent("customer_refund_processed", {
      subscription_id: "sub-1",
      subscription_number: "SUB-555",
      amount_paise: 50000,
    });
    expect(subRefund.subject).toContain("Tiffin SUB-555");
    expect(subRefund.text).not.toContain("Order your order");
  });

  it("fails over at runtime from Brevo (402 quota / 500) to Resend and prefers RESEND_FROM_EMAIL", async () => {
    vi.stubEnv("BREVO_API_KEY", "xkeysib-live");
    vi.stubEnv("RESEND_API_KEY", "re_live_backup");
    vi.stubEnv("EMAIL_FROM_ADDRESS", "brevo@foodxo.in");
    vi.stubEnv("RESEND_FROM_EMAIL", "resend@foodxo.in");

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Quota exhausted" }), { status: 402 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "re_failover_1" }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    const res = await sendTransactionalEmail({
      to: "user@example.com",
      subject: "Receipt",
      html: "<p>Hi</p>",
    });

    expect(res).toEqual({ delivered: true, providerId: "re_failover_1" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://api.brevo.com/v3/smtp/email");
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe("https://api.resend.com/emails");
    const resendBody = JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body)) as {
      from: string;
    };
    expect(resendBody.from).toBe(
      `${brandConfig.communications.emailSenderName} <resend@foodxo.in>`
    );
  });
});
