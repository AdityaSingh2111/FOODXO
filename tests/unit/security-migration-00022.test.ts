// tests/unit/security-migration-00022.test.ts
// Regression tests for 00022 SQL hardening invariants and atomic refund/clawback repo RPC wiring.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { tryAttachOpenBatchClawback } from "@/server/data/repositories/refunds-clawback.repo";
import { createAndApproveRefundRow } from "@/server/data/repositories/refunds-gateway.repo";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const ORDER_ID = "22222222-2222-4222-8222-222222222222";
const PAYMENT_ID = "33333333-3333-4333-8333-333333333333";
const REFUND_ID = "44444444-4444-4444-8444-444444444444";
const KITCHEN_ID = "55555555-5555-4555-8555-555555555555";

const MIGRATION_PATH = resolve(
  process.cwd(),
  "supabase/migrations/00022_security_onboarding_and_payment_hardening.sql"
);

describe("00022 repository atomic RPC wiring", () => {
  const rpcMock = vi.fn();
  // Narrow test stub holding only `.rpc()` so repository RPC wiring can run cleanly without a live DB.
  const fakeClient = { rpc: rpcMock } as unknown as TypedSupabaseClient;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls rpc_create_and_approve_refund and parses returned refund row", async () => {
    const mockRow = {
      id: REFUND_ID,
      order_id: ORDER_ID,
      subscription_id: null,
      payment_id: PAYMENT_ID,
      amount_paise: 18500,
      reason_code: "chef_rejected",
      reason_note: "Auto-cancelled: kitchen did not accept within 15 minutes",
      status: "approved",
      refund_destination: "original_source",
      idempotency_key: `sla-cancel:${ORDER_ID}`,
      requested_by: ADMIN_ID,
      approved_by: ADMIN_ID,
      approved_at: "2026-12-06T10:00:00.000Z",
      processed_by: null,
      processed_at: null,
      external_refund_reference: null,
      provider_refund_id: null,
      provider_refund_status: null,
      failure_reason: null,
      admin_notes: "SLA timeout refund",
      created_at: "2026-12-06T10:00:00.000Z",
      updated_at: "2026-12-06T10:00:00.000Z",
    };
    rpcMock.mockResolvedValueOnce({ data: mockRow, error: null });

    const row = await createAndApproveRefundRow(fakeClient, {
      targetType: "order",
      targetId: ORDER_ID,
      paymentId: PAYMENT_ID,
      amountPaise: 18500,
      reasonCode: "chef_rejected",
      reasonNote: "Auto-cancelled: kitchen did not accept within 15 minutes",
      idempotencyKey: `sla-cancel:${ORDER_ID}`,
      adminId: ADMIN_ID,
      adminNotes: "SLA timeout refund",
    });

    expect(rpcMock).toHaveBeenCalledWith("rpc_create_and_approve_refund", {
      p_target_type: "order",
      p_target_id: ORDER_ID,
      p_payment_id: PAYMENT_ID,
      p_amount_paise: 18500,
      p_reason_code: "chef_rejected",
      p_reason_note: "Auto-cancelled: kitchen did not accept within 15 minutes",
      p_idempotency_key: `sla-cancel:${ORDER_ID}`,
      p_admin_id: ADMIN_ID,
      p_admin_notes: "SLA timeout refund",
    });
    expect(row.id).toBe(REFUND_ID);
    expect(row.status).toBe("approved");
  });

  it("propagates mapped errors from rpc_create_and_approve_refund", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: "Cumulative refund amount exceeds remaining refundable total" },
    });

    await expect(
      createAndApproveRefundRow(fakeClient, {
        targetType: "order",
        targetId: ORDER_ID,
        paymentId: PAYMENT_ID,
        amountPaise: 10000,
        reasonCode: "other",
        reasonNote: "Admin manual refund",
        idempotencyKey: "refund-idem-err-1",
        adminId: ADMIN_ID,
      })
    ).rejects.toThrow();
  });

  it("calls rpc_attach_open_batch_clawback and skips non-positive amounts", async () => {
    const skipped = await tryAttachOpenBatchClawback(fakeClient, {
      kitchenId: KITCHEN_ID,
      adminId: ADMIN_ID,
      refundId: REFUND_ID,
      referenceLabel: "ORD-001",
      clawbackPaise: 0,
    });
    expect(skipped).toBe(false);
    expect(rpcMock).not.toHaveBeenCalled();

    rpcMock.mockResolvedValueOnce({
      data: { attached: true, alreadyAttached: false },
      error: null,
    });
    const attached = await tryAttachOpenBatchClawback(fakeClient, {
      kitchenId: KITCHEN_ID,
      adminId: ADMIN_ID,
      refundId: REFUND_ID,
      referenceLabel: "ORD-001",
      clawbackPaise: 12000,
    });

    expect(rpcMock).toHaveBeenCalledWith("rpc_attach_open_batch_clawback", {
      p_kitchen_id: KITCHEN_ID,
      p_admin_id: ADMIN_ID,
      p_refund_id: REFUND_ID,
      p_reference_label: "ORD-001",
      p_clawback_paise: 12000,
    });
    expect(attached).toBe(true);
  });
});

describe("00022 SQL security hardening invariants", () => {
  it("enforces all 12 onboarding, FSSAI, KYC, ledger, wallet, and Razorpay DB guards", () => {
    const sql = readFileSync(MIGRATION_PATH, "utf8");

    // 1 & 2: FSSAI column immutability and tighter CHECK constraint
    expect(sql).toContain("OR NEW.fssai_number IS DISTINCT FROM OLD.fssai_number");
    expect(sql).toContain("chk_kitchens_fssai_number_valid");
    expect(sql).toContain("RIGHT(fssai_number, 6) <> '000000'");

    // 3, 4, 5: Onboarding & verification SQL guards
    expect(sql).toContain("AND status <> 'archived'");
    expect(sql).toContain("COALESCE(v_existing_verified, false) OR v_grant");
    expect(sql).toContain("v_expected_prefix := 'kyc/' || v_uid::text || '/'");
    expect(sql).toContain("position('..' in v_key) > 0");

    // 6, 7, 8: Refund guard wallet reversal cap, promo expiry preservation, cross-user idempotency
    expect(sql).toContain("v_wallet_reversed");
    expect(sql).toContain("source_type = 'order_reversal'");
    expect(sql).toContain(
      "GREATEST(0::BIGINT, (v_payment_amount + v_wallet_applied) - v_wallet_reversed)"
    );
    expect(sql).not.toContain("now() + interval '30 days'");
    expect(sql).toContain("USING ERRCODE = '22023'");

    // 9 & 10: Razorpay refund NULL guard + expired late-capture protection
    expect(sql).toContain("provider_refund_id IS NULL");
    expect(sql).toContain("ORDER_EXPIRED_LATE_CAPTURE");

    // 11 & 12: Atomic service_role RPCs and safe search_path on every SECURITY DEFINER function
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.rpc_create_and_approve_refund");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.rpc_attach_open_batch_clawback");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.rpc_create_and_approve_refund");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.rpc_attach_open_batch_clawback");

    const definerCount = (sql.match(/SECURITY DEFINER/g) ?? []).length;
    const safeSearchPathCount = (sql.match(/SET search_path = public, pg_temp/g) ?? []).length;
    expect(definerCount).toBe(11);
    expect(safeSearchPathCount).toBe(definerCount);
  });
});
