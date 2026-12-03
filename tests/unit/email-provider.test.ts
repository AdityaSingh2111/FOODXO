// tests/unit/email-provider.test.ts
// Unit tests for Brevo primary EmailProvider, Resend fallback, retry/permanent status mapping, and HTML templates.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { brandConfig } from "@/config/brand";
import { sendViaBrevoEmail } from "@/server/adapters/notifications/brevo.adapter";
import {
  resolveEmailProvider,
  sendTransactionalEmail,
} from "@/server/adapters/notifications/email-provider";
import { buildEmailContent } from "@/server/adapters/notifications/templates";

describe("Prompt 31-B Free EmailProvider (Brevo Primary + Resend Fallback) & Templates", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends Brevo v3 SMTP email payload with defaults and separates transient vs permanent errors", async () => {
    vi.stubEnv("BREVO_API_KEY", "xkeysib-test-brevo");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://foodxo.example.test");

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ messageId: "<msg-brevo-1>" }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Rate limit exceeded" }), { status: 429 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Invalid recipient address" }), { status: 400 })
      )
      .mockRejectedValueOnce(new Error("Socket timeout"));
    vi.stubGlobal("fetch", fetchMock);

    expect(resolveEmailProvider()?.name).toBe("brevo");
    const okRes = await sendTransactionalEmail({
      to: "diner@example.test",
      subject: "Order update",
      html: "<p>Ready</p>",
      text: "Ready",
    });

    expect(okRes).toEqual({ delivered: true, providerId: "<msg-brevo-1>" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    const headers = init.headers as Record<string, string>;
    expect(headers["api-key"]).toBe("xkeysib-test-brevo");
    const sentBody = JSON.parse(String(init.body)) as {
      sender: { name: string; email: string };
      replyTo: { email: string };
      to: { email: string }[];
      htmlContent: string;
    };
    expect(sentBody.sender).toEqual({
      name: brandConfig.communications.emailSenderName,
      email: brandConfig.contact.noReplyEmail,
    });
    expect(sentBody.replyTo.email).toBe(brandConfig.contact.supportEmail);
    expect(sentBody.to).toEqual([{ email: "diner@example.test" }]);

    const rateLimited = await sendViaBrevoEmail({
      to: "diner@example.test",
      subject: "S",
      html: "<p>H</p>",
    });
    expect(rateLimited.delivered).toBe(false);
    expect(rateLimited.permanent).toBe(false);

    const badReq = await sendViaBrevoEmail({
      to: "bad",
      subject: "S",
      html: "<p>H</p>",
    });
    expect(badReq.delivered).toBe(false);
    expect(badReq.permanent).toBe(true);

    const netErr = await sendViaBrevoEmail({
      to: "diner@example.test",
      subject: "S",
      html: "<p>H</p>",
    });
    expect(netErr.delivered).toBe(false);
    expect(netErr.permanent).toBe(false);
  });

  it("falls back cleanly to Resend when BREVO_API_KEY is unset and handles missing keys gracefully", async () => {
    vi.stubEnv("BREVO_API_KEY", "");
    vi.stubEnv("RESEND_API_KEY", "");
    expect(resolveEmailProvider()).toBeNull();
    const unconfigured = await sendTransactionalEmail({
      to: "a@example.test",
      subject: "Test",
      html: "<p>Test</p>",
    });
    expect(unconfigured).toEqual({
      delivered: false,
      permanent: false,
      error: "No transactional email provider (Brevo or Resend) is configured.",
    });

    vi.stubEnv("RESEND_API_KEY", "re_fallback_key");
    vi.stubEnv("EMAIL_FROM_ADDRESS", "updates@example.test");
    expect(resolveEmailProvider()?.name).toBe("resend");

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "re_123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const resendRes = await sendTransactionalEmail({
      to: "customer@example.test",
      subject: "Fallback test",
      html: "<p>Hello</p>",
    });
    expect(resendRes).toEqual({ delivered: true, providerId: "re_123" });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://api.resend.com/emails");
  });

  it("renders mobile-first HTML layout with brandConfig defaults, CTA URL, and strict HTML escaping", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://foodxo.in");

    const xssPayloadEmail = buildEmailContent("customer_manual_upi_rejected", {
      order_id: "ord-99",
      order_number: "ORD-99",
      note: '<script>alert("xss")</script> & mismatched UTR',
    });

    expect(xssPayloadEmail.subject).toContain(brandConfig.name);
    expect(xssPayloadEmail.html).toContain("https://foodxo.in/orders/ord-99");
    expect(xssPayloadEmail.html).toContain(`mailto:${brandConfig.contact.supportEmail}`);
    expect(xssPayloadEmail.html).not.toContain("<script>");
    expect(xssPayloadEmail.html).toContain("&lt;script&gt;");

    const partnerDecision = buildEmailContent("partner_application_decided", {
      decision: "approved",
    });
    expect(partnerDecision.html).toContain("https://foodxo.in/chef");
    expect(partnerDecision.text).toContain("Partner application approved");
  });
});
