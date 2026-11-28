// tests/integration/cron-expiry.test.ts
// Live PostgreSQL integration tests verifying service-role lockout, automated expiry of
// stale initiated/rejected orders with stock release, protection of submitted-UTR orders,
// and SKIP LOCKED outbox claiming + 'retry' constraint persistence.

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

import { dispatchPendingNotifications } from "@/server/adapters/notifications/dispatcher";

import type { Database } from "@/server/data/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

type TypedClient = SupabaseClient<Database, "public">;

interface LocalSupabaseEnv {
  readonly url: string;
  readonly anonKey: string;
  readonly serviceRoleKey: string;
}

const reserveResultSchema = z.object({
  order_id: z.string(),
  order_number: z.string(),
  payment_id: z.string(),
  status: z.string(),
  payment_status: z.string(),
});

const expireResultSchema = z.object({
  expired_count: z.number(),
  expired_order_ids: z.array(z.string()),
});

function parseEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const entries: Record<string, string> = {};
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    entries[key] = val;
  }
  return entries;
}

function readSupabaseCliStatus(): Partial<LocalSupabaseEnv> | null {
  const candidates = ["supabase"];
  if (process.platform === "win32" && process.env.USERPROFILE) {
    candidates.push(path.join(process.env.USERPROFILE, "scoop", "shims", "supabase.exe"));
  }

  for (const bin of candidates) {
    try {
      const output = execFileSync(bin, ["status", "-o", "json"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 20000,
      });
      const jsonStart = output.indexOf("{");
      if (jsonStart === -1) continue;
      const parsed = z
        .object({
          API_URL: z.string().optional(),
          ANON_KEY: z.string().optional(),
          SERVICE_ROLE_KEY: z.string().optional(),
        })
        .parse(JSON.parse(output.slice(jsonStart)));
      return {
        ...(parsed.API_URL ? { url: parsed.API_URL } : {}),
        ...(parsed.ANON_KEY ? { anonKey: parsed.ANON_KEY } : {}),
        ...(parsed.SERVICE_ROLE_KEY ? { serviceRoleKey: parsed.SERVICE_ROLE_KEY } : {}),
      };
    } catch {
      continue;
    }
  }
  return null;
}

async function resolveLocalSupabaseEnv(): Promise<LocalSupabaseEnv | null> {
  const envFile = parseEnvFile(path.resolve(process.cwd(), ".env.local"));
  let url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? envFile.NEXT_PUBLIC_SUPABASE_URL;
  let anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? envFile.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? envFile.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceRoleKey) {
    const cliEnv = readSupabaseCliStatus();
    url = url ?? cliEnv?.url;
    anonKey = anonKey ?? cliEnv?.anonKey;
    serviceRoleKey = serviceRoleKey ?? cliEnv?.serviceRoleKey;
  }

  if (!url || !anonKey || !serviceRoleKey) {
    return null;
  }

  try {
    const response = await fetch(`${url}/rest/v1/`, {
      method: "GET",
      headers: { apikey: anonKey },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return null;
  } catch {
    return null;
  }

  return { url, anonKey, serviceRoleKey };
}

function decodeBase32(base32: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleaned = base32.replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid base32 character: ${ch}`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotpCode(secretBase32: string): string {
  const key = decodeBase32(secretBase32);
  const step = Math.floor(Date.now() / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(step));

  const digest = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const lastByte = digest[digest.length - 1] ?? 0;
  const offset = lastByte & 0x0f;
  const b0 = (digest[offset] ?? 0) & 0x7f;
  const b1 = digest[offset + 1] ?? 0;
  const b2 = digest[offset + 2] ?? 0;
  const b3 = digest[offset + 3] ?? 0;
  const binary = (b0 << 24) | (b1 << 16) | (b2 << 8) | b3;
  return String(binary % 1_000_000).padStart(6, "0");
}

function randomTwelveDigitUtr(): string {
  return String(crypto.randomInt(100_000_000_000, 999_999_999_999));
}

function createScopedClient(url: string, key: string): TypedClient {
  return createClient<Database, "public">(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

const localSupabase = await resolveLocalSupabaseEnv();

describe.skipIf(!localSupabase)(
  localSupabase
    ? "Cron Order Expiry & Outbox Claim RPCs (Local Supabase)"
    : "Cron Order Expiry & Outbox Claim RPCs [SKIPPED: Local Supabase unreachable]",
  () => {
    const runTag = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
    const password = `CronPass!${runTag}`;

    let serviceClient: TypedClient | undefined;
    let customerClient: TypedClient | undefined;
    let adminAal2Client: TypedClient | undefined;

    let customerId = "";
    let localityId = "";
    let addressId = "";
    let kitchenId = "";
    let scheduleId = "";
    let scheduleItemId = "";

    beforeAll(async () => {
      if (!localSupabase) return;

      const svc = createScopedClient(localSupabase.url, localSupabase.serviceRoleKey);
      serviceClient = svc;

      const createAndSignIn = async (prefix: string) => {
        const email = `${prefix}-${runTag}@integration.test`;
        const { data: created, error: createErr } = await svc.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: `${prefix} ${runTag}` },
        });
        if (createErr || !created.user) {
          throw new Error(`Failed creating user ${prefix}: ${createErr?.message ?? "unknown"}`);
        }

        const client = createScopedClient(localSupabase.url, localSupabase.anonKey);
        const { error: signInErr } = await client.auth.signInWithPassword({ email, password });
        if (signInErr) {
          throw new Error(`Failed signing in ${prefix}: ${signInErr.message}`);
        }
        return { userId: created.user.id, email, client };
      };

      const customer = await createAndSignIn("cron-cust");
      const chef = await createAndSignIn("cron-chef");
      const admin = await createAndSignIn("cron-admin");

      customerId = customer.userId;
      customerClient = customer.client;
      adminAal2Client = admin.client;

      const { error: roleErr } = await svc.from("user_roles").insert([
        { profile_id: chef.userId, role: "chef" },
        { profile_id: admin.userId, role: "admin" },
      ]);
      if (roleErr) throw new Error(`Failed assigning roles: ${roleErr.message}`);

      const { data: enrolled, error: enrollErr } = await admin.client.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `cron-admin-${runTag}`,
      });
      if (enrollErr || !enrolled || enrolled.type !== "totp") {
        throw new Error(`MFA enroll failed: ${enrollErr?.message ?? "unknown"}`);
      }

      const { error: verifyErr } = await admin.client.auth.mfa.challengeAndVerify({
        factorId: enrolled.id,
        code: generateTotpCode(enrolled.totp.secret),
      });
      if (verifyErr) throw new Error(`MFA verify failed: ${verifyErr.message}`);

      const { data: loc, error: locErr } = await svc
        .from("localities")
        .insert({
          slug: `cron-zone-${runTag}`,
          name: `Cron Zone ${runTag}`,
          city: "Test City",
          pincodes: ["110002"],
          is_active: true,
        })
        .select()
        .single();
      if (locErr || !loc) throw new Error(`Locality insert failed: ${locErr?.message}`);
      localityId = loc.id;

      const { data: addr, error: addrErr } = await svc
        .from("addresses")
        .insert({
          profile_id: customerId,
          locality_id: localityId,
          label: "Home",
          recipient_name: "Cron Customer",
          recipient_phone: "+919876543215",
          line1: "42 Test Street",
          landmark: "Near Clock Tower",
          pincode: "110002",
          is_default: true,
        })
        .select()
        .single();
      if (addrErr || !addr) throw new Error(`Address insert failed: ${addrErr?.message}`);
      addressId = addr.id;

      const { data: kitchen, error: kitErr } = await svc
        .from("kitchens")
        .insert({
          owner_profile_id: chef.userId,
          locality_id: localityId,
          slug: `cron-kitchen-${runTag}`,
          display_name: `Cron Kitchen ${runTag}`,
          status: "approved",
          is_accepting_orders: true,
          commission_bps: 1500,
        })
        .select()
        .single();
      if (kitErr || !kitchen) throw new Error(`Kitchen insert failed: ${kitErr?.message}`);
      kitchenId = kitchen.id;

      const { data: dish, error: dishErr } = await svc
        .from("menu_items")
        .insert({
          kitchen_id: kitchenId,
          name: "Cron Expiry Verification Platter",
          description: "Home cooked platter used to verify unpaid expiry stock release.",
          portion_description: "Serves 1 adult",
          category: "lunch",
          dietary_type: "veg",
          base_price_paise: 22000,
          packaging_fee_paise: 1000,
          is_active: true,
        })
        .select()
        .single();
      if (dishErr || !dish) throw new Error(`Dish insert failed: ${dishErr?.message}`);

      const nowMs = Date.now();
      const istDate = new Date(nowMs + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
      const { data: sched, error: schedErr } = await svc
        .from("menu_schedules")
        .insert({
          kitchen_id: kitchenId,
          service_date: istDate,
          meal_slot: "lunch",
          order_cutoff_at: new Date(nowMs + 2 * 3600 * 1000).toISOString(),
          delivery_window_start: new Date(nowMs + 4 * 3600 * 1000).toISOString(),
          delivery_window_end: new Date(nowMs + 5 * 3600 * 1000).toISOString(),
          status: "published",
        })
        .select()
        .single();
      if (schedErr || !sched) throw new Error(`Schedule insert failed: ${schedErr?.message}`);
      scheduleId = sched.id;

      const { data: schedItem, error: siErr } = await svc
        .from("menu_schedule_items")
        .insert({
          schedule_id: scheduleId,
          menu_item_id: dish.id,
          total_portions: 6,
          max_per_order: 5,
        })
        .select()
        .single();
      if (siErr || !schedItem) throw new Error(`Schedule item insert failed: ${siErr?.message}`);
      scheduleItemId = schedItem.id;
    }, 30000);

    afterAll(async () => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    });

    it("rejects non-service-role callers on rpc_expire_unpaid_orders and rpc_claim_outbox_notifications", async () => {
      if (!customerClient || !adminAal2Client) throw new Error("Missing clients");

      const custExpire = await customerClient.rpc("rpc_expire_unpaid_orders", {
        p_batch_limit: 10,
      });
      expect(custExpire.error).not.toBeNull();

      const adminExpire = await adminAal2Client.rpc("rpc_expire_unpaid_orders", {
        p_batch_limit: 10,
      });
      expect(adminExpire.error).not.toBeNull();

      const custClaim = await customerClient.rpc("rpc_claim_outbox_notifications", {
        p_batch_limit: 10,
      });
      expect(custClaim.error).not.toBeNull();

      const adminClaim = await adminAal2Client.rpc("rpc_claim_outbox_notifications", {
        p_batch_limit: 10,
      });
      expect(adminClaim.error).not.toBeNull();
    });

    it("expires stale initiated & rejected orders while preserving submitted-UTR orders and releasing reserved_portions", async () => {
      if (!serviceClient || !customerClient || !adminAal2Client) {
        throw new Error("Missing clients");
      }

      // 1) Order A: stays in 'initiated' payment state (should expire).
      const resA = await customerClient.rpc("rpc_reserve_and_create_order", {
        p_kitchen_id: kitchenId,
        p_schedule_id: scheduleId,
        p_address_id: addressId,
        p_items: [{ menu_schedule_item_id: scheduleItemId, quantity: 2 }],
        p_idempotency_key: `cron-exp-a-${runTag}`,
      });
      expect(resA.error).toBeNull();
      const orderA = reserveResultSchema.parse(resA.data);

      // 2) Order B: customer submits UTR ('submitted') — MUST NEVER expire.
      const resB = await customerClient.rpc("rpc_reserve_and_create_order", {
        p_kitchen_id: kitchenId,
        p_schedule_id: scheduleId,
        p_address_id: addressId,
        p_items: [{ menu_schedule_item_id: scheduleItemId, quantity: 1 }],
        p_idempotency_key: `cron-exp-b-${runTag}`,
      });
      expect(resB.error).toBeNull();
      const orderB = reserveResultSchema.parse(resB.data);

      const submitB = await customerClient.rpc("rpc_submit_manual_upi_utr", {
        p_payment_id: orderB.payment_id,
        p_utr: randomTwelveDigitUtr(),
      });
      expect(submitB.error).toBeNull();

      // 3) Order C: customer submits UTR, admin rejects ('rejected') — overdue order SHOULD expire.
      const resC = await customerClient.rpc("rpc_reserve_and_create_order", {
        p_kitchen_id: kitchenId,
        p_schedule_id: scheduleId,
        p_address_id: addressId,
        p_items: [{ menu_schedule_item_id: scheduleItemId, quantity: 1 }],
        p_idempotency_key: `cron-exp-c-${runTag}`,
      });
      expect(resC.error).toBeNull();
      const orderC = reserveResultSchema.parse(resC.data);

      const submitC = await customerClient.rpc("rpc_submit_manual_upi_utr", {
        p_payment_id: orderC.payment_id,
        p_utr: randomTwelveDigitUtr(),
      });
      expect(submitC.error).toBeNull();

      const rejectC = await adminAal2Client.rpc("rpc_verify_manual_upi_payment", {
        p_payment_id: orderC.payment_id,
        p_decision: "rejected",
        p_note: "UTR did not settle in test bank statement",
      });
      expect(rejectC.error).toBeNull();

      // Confirm 4 portions currently reserved across A(2) + B(1) + C(1).
      const { data: beforeMsi } = await serviceClient
        .from("menu_schedule_items")
        .select("reserved_portions")
        .eq("id", scheduleItemId)
        .single();
      expect(beforeMsi?.reserved_portions).toBe(4);

      // Backdate created_at past configured expiry cutoff (45 minutes ago).
      const expiredTimestamp = new Date(Date.now() - 45 * 60 * 1000).toISOString();
      const { error: backdateErr } = await serviceClient
        .from("orders")
        .update({ created_at: expiredTimestamp })
        .in("id", [orderA.order_id, orderB.order_id, orderC.order_id]);
      expect(backdateErr).toBeNull();

      // Execute automated expiry RPC as service_role.
      const expireRes = await serviceClient.rpc("rpc_expire_unpaid_orders", {
        p_batch_limit: 50,
      });
      expect(expireRes.error).toBeNull();
      const summary = expireResultSchema.parse(expireRes.data);

      expect(summary.expired_order_ids).toContain(orderA.order_id);
      expect(summary.expired_order_ids).toContain(orderC.order_id);
      expect(summary.expired_order_ids).not.toContain(orderB.order_id);

      // Verify order statuses and payment statuses.
      const { data: ordersAfter } = await serviceClient
        .from("orders")
        .select("id, status")
        .in("id", [orderA.order_id, orderB.order_id, orderC.order_id]);
      const orderStatusMap = Object.fromEntries((ordersAfter ?? []).map((o) => [o.id, o.status]));
      expect(orderStatusMap[orderA.order_id]).toBe("expired");
      expect(orderStatusMap[orderC.order_id]).toBe("expired");
      expect(orderStatusMap[orderB.order_id]).toBe("awaiting_payment");

      const { data: paymentsAfter } = await serviceClient
        .from("payments")
        .select("id, status")
        .in("id", [orderA.payment_id, orderB.payment_id, orderC.payment_id]);
      const payStatusMap = Object.fromEntries((paymentsAfter ?? []).map((p) => [p.id, p.status]));
      expect(payStatusMap[orderA.payment_id]).toBe("expired");
      expect(payStatusMap[orderC.payment_id]).toBe("expired");
      expect(payStatusMap[orderB.payment_id]).toBe("submitted");

      // Only Order B's 1 portion should remain reserved (3 portions released).
      const { data: afterMsi } = await serviceClient
        .from("menu_schedule_items")
        .select("reserved_portions")
        .eq("id", scheduleItemId)
        .single();
      expect(afterMsi?.reserved_portions).toBe(1);

      // Verify release movement + audit_logs + order_status_history + outbox rows exist.
      const { data: releaseMoves } = await serviceClient
        .from("inventory_movements")
        .select("order_id, movement_type, quantity_delta")
        .in("order_id", [orderA.order_id, orderC.order_id])
        .eq("movement_type", "release");
      expect(releaseMoves).toHaveLength(2);

      const { data: audits } = await serviceClient
        .from("audit_logs")
        .select("actor_role, action, entity_id")
        .eq("action", "order.auto_expired")
        .in("entity_id", [orderA.order_id, orderC.order_id]);
      expect(audits).toHaveLength(2);
      expect(audits?.every((a) => a.actor_role === "system")).toBe(true);

      const { data: outboxRows } = await serviceClient
        .from("notification_outbox")
        .select("id, template_key, status")
        .in("idempotency_key", [
          `notify-order-expired:${orderA.order_id}`,
          `notify-order-expired:${orderC.order_id}`,
        ]);
      expect(outboxRows).toHaveLength(2);
      expect(outboxRows?.every((r) => r.status === "pending")).toBe(true);

      // Re-running expiry RPC immediately should be idempotent.
      const rerun = await serviceClient.rpc("rpc_expire_unpaid_orders", { p_batch_limit: 50 });
      expect(rerun.error).toBeNull();
      const rerunParsed = expireResultSchema.parse(rerun.data);
      expect(rerunParsed.expired_order_ids).not.toContain(orderA.order_id);
      expect(rerunParsed.expired_order_ids).not.toContain(orderC.order_id);
    }, 30000);

    it("claims outbox rows atomically with SKIP LOCKED and supports 'retry' backoff persistence", async () => {
      if (!serviceClient) throw new Error("Missing serviceClient");

      vi.stubEnv("RESEND_API_KEY", "re_live_db_test");
      vi.stubEnv("RESEND_FROM_EMAIL", "orders@example.com");
      vi.stubEnv("TELEGRAM_BOT_TOKEN", "bot_live_db_test");
      vi.stubEnv("TELEGRAM_ADMIN_CHAT_ID", "-100999999");

      // Insert an isolated due outbox row to exercise transient 503 -> 'retry' against live Postgres CHECK constraint.
      const retryIdemKey = `test-retry-row:${runTag}`;
      const { data: insertedRow, error: insErr } = await serviceClient
        .from("notification_outbox")
        .insert({
          channel: "email",
          recipient: customerId,
          template_key: "order_expired",
          payload: { order_id: "00000000-0000-0000-0000-000000000000", order_number: "ORD-RETRY" },
          idempotency_key: retryIdemKey,
          next_attempt_at: "2020-01-01T00:00:00.000Z",
        })
        .select()
        .single();
      expect(insErr).toBeNull();
      expect(insertedRow).not.toBeNull();

      // Stub outbound Resend/Telegram HTTP calls to return 503 while passing Supabase calls through.
      const realFetch = globalThis.fetch;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
          const url =
            typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
          if (
            url.startsWith("https://api.resend.com/") ||
            url.startsWith("https://api.telegram.org/")
          ) {
            return new Response(JSON.stringify({ message: "Downstream 503" }), { status: 503 });
          }
          return realFetch(input, init);
        })
      );

      let summary: Awaited<ReturnType<typeof dispatchPendingNotifications>>;
      try {
        summary = await dispatchPendingNotifications(50, { client: serviceClient });
      } finally {
        vi.unstubAllGlobals();
      }
      expect(summary.processed).toBeGreaterThanOrEqual(1);
      expect(summary.retried).toBeGreaterThanOrEqual(1);

      const { data: afterRetry, error: checkErr } = await serviceClient
        .from("notification_outbox")
        .select("status, attempts, last_error, next_attempt_at")
        .eq("id", insertedRow?.id ?? "")
        .single();
      expect(checkErr).toBeNull();
      expect(afterRetry?.status).toBe("retry");
      expect(afterRetry?.attempts).toBe(1);
      expect(afterRetry?.last_error).toContain("503");

      // Subsequent immediate claim MUST skip rows scheduled for future retry backoff.
      const secondClaim = await serviceClient.rpc("rpc_claim_outbox_notifications", {
        p_batch_limit: 50,
      });
      expect(secondClaim.error).toBeNull();
      const secondIds = (secondClaim.data ?? []).map((row) => row.id);
      expect(secondIds).not.toContain(insertedRow?.id);
    }, 30000);
  }
);
