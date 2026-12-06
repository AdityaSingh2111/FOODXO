// tests/unit/brand-notifications.test.ts
// Unit tests verifying Resend sender display name, email subject/footer, and Telegram headers read brandConfig.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { brandConfig } from "@/config/brand";
import { sendResendEmail } from "@/server/adapters/notifications/resend.adapter";
import { buildEmailContent, buildTelegramMessage } from "@/server/adapters/notifications/templates";

describe("Branded Resend & Telegram notification templates", () => {
  beforeEach(() => {
    vi.stubEnv("RESEND_API_KEY", "re_test_brand_key");
    vi.stubEnv("RESEND_FROM_EMAIL", "orders@example.com");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("formats email subject prefix, branded HTML/text footer, and optional support email from brandConfig", () => {
    const baseEmail = buildEmailContent("order_expired", {
      order_number: "ORD-2026-0042",
    });

    expect(baseEmail.subject).toBe(`[${brandConfig.name}] Order ORD-2026-0042 Expired`);
    expect(baseEmail.html).toContain(brandConfig.name);
    expect(baseEmail.html).toContain(`src="https://foodxo.in${brandConfig.identity.icons.pwa192}"`);
    expect(baseEmail.html).toContain(`alt="${brandConfig.name}"`);
    expect(baseEmail.html).toContain(brandConfig.tagline);
    expect(baseEmail.html).toContain(brandConfig.supportingMessage);
    expect(baseEmail.html).toContain(brandConfig.communications.supportLabel);
    expect(baseEmail.text).toContain(`${brandConfig.name} — ${brandConfig.tagline}`);
    expect(baseEmail.text).toContain(brandConfig.communications.supportLabel);

    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://foodxo.example.test/");
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_EMAIL", "help@example.test");
    const rejectedEmail = buildEmailContent("customer_manual_upi_rejected", {
      order_number: "ORD-2026-0043",
    });
    expect(rejectedEmail.html).toContain(
      `src="https://foodxo.example.test${brandConfig.identity.icons.pwa192}"`
    );
    expect(rejectedEmail.html).toContain("mailto:help@example.test");
    expect(rejectedEmail.text).toContain("help@example.test");
  });

  it("prefixes Telegram operational alerts with brandConfig.name", () => {
    const upiAlert = buildTelegramMessage("admin_manual_upi_verification_needed", {
      order_number: "ORD-2026-0055",
      amount_paise: 32500,
    });
    const chefAlert = buildTelegramMessage("chef_new_order_placed", {
      order_number: "ORD-2026-0056",
    });

    expect(upiAlert.startsWith(`[${brandConfig.name}] `)).toBe(true);
    expect(upiAlert).toContain("ORD-2026-0055");
    expect(chefAlert.startsWith(`[${brandConfig.name}] `)).toBe(true);
    expect(chefAlert).toContain("ORD-2026-0056");
  });

  it("uses brandConfig.communications.emailSenderName as the Resend sender display name", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "email_brand_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await sendResendEmail({
      to: "customer@example.com",
      subject: `[${brandConfig.name}] Payment Verified`,
      html: "<p>Verified</p>",
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsedBody = JSON.parse(String(init.body)) as { from: string };
    expect(parsedBody.from).toBe(
      `${brandConfig.communications.emailSenderName} <orders@example.com>`
    );
  });
});
