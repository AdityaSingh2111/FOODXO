// tests/unit/razorpay-crypto-and-adapter.test.ts
// Unit tests for HMAC-SHA256 checkout & webhook signatures and zero-dependency Razorpay fetch adapter.

import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors/app-error";
import {
  createRazorpayOrder,
  fetchRazorpayOrderPayments,
  isRazorpayConfigured,
} from "@/server/integrations/payments/razorpay.adapter";
import {
  buildRazorpayBasicAuthHeader,
  deriveDeterministicWebhookEventId,
  isRazorpayWebhookSecretConfigured,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from "@/server/integrations/payments/razorpay.crypto";

describe("Razorpay Crypto & Zero-Dependency HTTP Adapter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_12345");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "top_secret_key_67890");
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "whsec_secret_abcde");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("verifies checkout HMAC-SHA256 signatures via constant-time comparison and rejects tampering", () => {
    const orderId = "order_RzpTest1001";
    const paymentId = "pay_RzpTest9001";
    const validSig = createHmac("sha256", "top_secret_key_67890")
      .update(`${orderId}|${paymentId}`, "utf8")
      .digest("hex");

    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        signature: validSig,
      })
    ).toBe(true);

    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        signature: validSig.slice(0, -2) + "ff",
      })
    ).toBe(false);

    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        signature: "not-hex!",
      })
    ).toBe(false);

    vi.stubEnv("RAZORPAY_KEY_SECRET", "");
    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        signature: validSig,
      })
    ).toBe(false);
  });

  it("verifies raw-body webhook HMAC-SHA256 signatures and rejects modified whitespace", () => {
    const rawBody = '{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_1"}}}}';
    const validSig = createHmac("sha256", "whsec_secret_abcde")
      .update(rawBody, "utf8")
      .digest("hex");

    expect(isRazorpayWebhookSecretConfigured()).toBe(true);
    expect(verifyRazorpayWebhookSignature({ rawBody, signatureHeader: validSig })).toBe(true);
    expect(
      verifyRazorpayWebhookSignature({ rawBody: `${rawBody} `, signatureHeader: validSig })
    ).toBe(false);
    expect(verifyRazorpayWebhookSignature({ rawBody, signatureHeader: null })).toBe(false);

    expect(deriveDeterministicWebhookEventId("payment.captured", "pay_1", 1700000)).toMatch(
      /^rzp-det-[a-f0-9]{40}$/
    );
  });

  it("creates Razorpay orders in exact integer paise INR using Basic Auth and classifies timeouts", async () => {
    expect(isRazorpayConfigured()).toBe(true);
    expect(buildRazorpayBasicAuthHeader("rzp_test_12345", "top_secret_key_67890")).toBe(
      `Basic ${Buffer.from("rzp_test_12345:top_secret_key_67890", "utf8").toString("base64")}`
    );

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: "order_RzpCreated99",
          amount: 42000,
          currency: "INR",
          receipt: "ORD-20261203-00012",
          status: "created",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const created = await createRazorpayOrder({
      amountPaise: 42000,
      receipt: "ORD-20261203-00012",
      notes: { target_type: "order" },
    });
    expect(created).toMatchObject({ id: "order_RzpCreated99", amount: 42000, currency: "INR" });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.razorpay.com/v1/orders");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Basic /);
    expect(JSON.parse(String(init.body))).toEqual({
      amount: 42000,
      currency: "INR",
      receipt: "ORD-20261203-00012",
      notes: { target_type: "order" },
    });

    const timeoutErr = new Error("Request aborted due to timeout");
    timeoutErr.name = "TimeoutError";
    fetchMock.mockRejectedValueOnce(timeoutErr);

    await expect(
      createRazorpayOrder({ amountPaise: 42000, receipt: "ORD-TIMEOUT" })
    ).rejects.toThrow(/timed out/i);
  });

  it("rejects mismatched currency/amount responses and fetches order payments cleanly", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: "order_Bad", amount: 100, currency: "INR", status: "created" }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              { id: "pay_Cap1", status: "captured", amount: 42000, currency: "INR", fee: 990 },
            ],
          }),
          { status: 200 }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      createRazorpayOrder({ amountPaise: 42000, receipt: "ORD-MISMATCH" })
    ).rejects.toThrow(AppError);

    const payments = await fetchRazorpayOrderPayments("order_RzpCreated99");
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({ id: "pay_Cap1", status: "captured", amount: 42000 });
  });
});
