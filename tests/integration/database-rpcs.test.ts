// tests/integration/database-rpcs.test.ts
// Live PostgreSQL integration tests verifying atomic RPCs, concurrency locking,
// duplicate UTR rejection, aal2 MFA enforcement, PLATFORM_BANK ledger balance,
// idempotent stock release, manual 4-state refund caps, and append-only triggers.

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { SupabaseClient } from "@supabase/supabase-js";

interface TestDatabase {
  public: {
    Tables: {
      user_roles: {
        Row: {
          id: string;
          profile_id: string;
          role: "customer" | "chef" | "admin" | "delivery_operator";
          revoked_at: string | null;
        };
        Insert: {
          profile_id: string;
          role: "customer" | "chef" | "admin" | "delivery_operator";
        };
        Update: {
          revoked_at?: string | null;
        };
        Relationships: [];
      };
      localities: {
        Row: {
          id: string;
          slug: string;
          name: string;
          city: string;
          pincodes: string[];
          is_active: boolean;
        };
        Insert: {
          slug: string;
          name: string;
          city: string;
          pincodes: string[];
          is_active: boolean;
        };
        Update: {
          is_active?: boolean;
        };
        Relationships: [];
      };
      addresses: {
        Row: {
          id: string;
          profile_id: string;
          locality_id: string;
          label: string;
          recipient_name: string;
          recipient_phone: string;
          line1: string;
          landmark: string;
          pincode: string;
          is_default: boolean;
        };
        Insert: {
          profile_id: string;
          locality_id: string;
          label: string;
          recipient_name: string;
          recipient_phone: string;
          line1: string;
          landmark: string;
          pincode: string;
          is_default?: boolean;
        };
        Update: {
          label?: string;
        };
        Relationships: [];
      };
      kitchens: {
        Row: {
          id: string;
          owner_profile_id: string;
          locality_id: string;
          slug: string;
          display_name: string;
          status: string;
          is_accepting_orders: boolean;
          commission_bps: number;
        };
        Insert: {
          owner_profile_id: string;
          locality_id: string;
          slug: string;
          display_name: string;
          status: string;
          is_accepting_orders: boolean;
          commission_bps: number;
        };
        Update: {
          is_accepting_orders?: boolean;
        };
        Relationships: [];
      };
      menu_items: {
        Row: {
          id: string;
          kitchen_id: string;
          name: string;
          description: string;
          portion_description: string;
          category: string;
          dietary_type: string;
          base_price_paise: number;
          packaging_fee_paise: number;
          is_active: boolean;
        };
        Insert: {
          kitchen_id: string;
          name: string;
          description: string;
          portion_description: string;
          category: string;
          dietary_type: string;
          base_price_paise: number;
          packaging_fee_paise: number;
          is_active: boolean;
        };
        Update: {
          is_active?: boolean;
        };
        Relationships: [];
      };
      menu_schedules: {
        Row: {
          id: string;
          kitchen_id: string;
          service_date: string;
          meal_slot: string;
          order_cutoff_at: string;
          delivery_window_start: string;
          delivery_window_end: string;
          status: string;
        };
        Insert: {
          kitchen_id: string;
          service_date: string;
          meal_slot: string;
          order_cutoff_at: string;
          delivery_window_start: string;
          delivery_window_end: string;
          status: string;
        };
        Update: {
          status?: string;
        };
        Relationships: [];
      };
      menu_schedule_items: {
        Row: {
          id: string;
          schedule_id: string;
          menu_item_id: string;
          total_portions: number;
          reserved_portions: number;
          sold_portions: number;
          max_per_order: number;
        };
        Insert: {
          schedule_id: string;
          menu_item_id: string;
          total_portions: number;
          max_per_order: number;
        };
        Update: {
          total_portions?: number;
        };
        Relationships: [];
      };
      orders: {
        Row: {
          id: string;
          status: string;
          grand_total_paise: number;
          platform_fee_paise: number;
          kitchen_net_paise: number;
          packaging_fee_paise: number;
          delivery_fee_paise: number;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          order_id: string;
          status: string;
          amount_paise: number;
          submitted_utr: string | null;
          verified_by: string | null;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      refunds: {
        Row: {
          id: string;
          order_id: string;
          status: string;
          amount_paise: number;
          external_refund_reference: string | null;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      inventory_movements: {
        Row: {
          id: string;
          order_id: string;
          menu_schedule_item_id: string;
          movement_type: string;
          quantity_delta: number;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      ledger_journals: {
        Row: {
          id: string;
          reference_type: string;
          reference_id: string;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      ledger_entries: {
        Row: {
          id: string;
          journal_id: string;
          account_code: string;
          direction: string;
          amount_paise: number;
          order_id: string | null;
        };
        Insert: Record<string, never>;
        Update: {
          amount_paise?: number;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          action: string;
          entity_type: string;
          entity_id: string;
        };
        Insert: Record<string, never>;
        Update: {
          action?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      rpc_reserve_and_create_order: {
        Args: {
          p_kitchen_id: string;
          p_schedule_id: string;
          p_address_id: string;
          p_items: Array<{ menu_schedule_item_id: string; quantity: number }>;
          p_idempotency_key: string;
        };
        Returns: unknown;
      };
      rpc_submit_manual_upi_utr: {
        Args: {
          p_payment_id: string;
          p_utr: string;
        };
        Returns: unknown;
      };
      rpc_verify_manual_upi_payment: {
        Args: {
          p_payment_id: string;
          p_decision: "verified" | "rejected";
          p_note: string;
        };
        Returns: unknown;
      };
      rpc_transition_order_status: {
        Args: {
          p_order_id: string;
          p_to_status: string;
          p_reason?: string | null;
        };
        Returns: unknown;
      };
      rpc_manage_manual_refund: {
        Args: {
          p_action: "request" | "approve" | "process" | "reject";
          p_order_id?: string | null;
          p_refund_id?: string | null;
          p_amount_paise?: number | null;
          p_reason_code?: string | null;
          p_reason_note?: string | null;
          p_idempotency_key?: string | null;
          p_external_refund_reference?: string | null;
          p_admin_notes?: string | null;
        };
        Returns: unknown;
      };
    };
  };
}

type TypedSupabaseClient = SupabaseClient<TestDatabase, "public">;

interface LocalSupabaseEnv {
  readonly url: string;
  readonly anonKey: string;
  readonly serviceRoleKey: string;
}

const reserveResultSchema = z.object({
  order_id: z.string(),
  order_number: z.string(),
  invoice_number: z.string(),
  status: z.string(),
  payment_id: z.string(),
  payment_status: z.string(),
  subtotal_paise: z.number(),
  packaging_fee_paise: z.number(),
  delivery_fee_paise: z.number(),
  grand_total_paise: z.number(),
  platform_fee_paise: z.number(),
  kitchen_net_paise: z.number(),
  idempotent_replay: z.boolean(),
});

const submitUtrResultSchema = z.object({
  payment_id: z.string(),
  order_id: z.string(),
  payment_status: z.string(),
  order_status: z.string(),
  submitted_utr: z.string(),
});

const verifyPaymentResultSchema = z.object({
  payment_id: z.string(),
  order_id: z.string(),
  payment_status: z.string(),
  order_status: z.string(),
  journal_id: z.string().nullable(),
});

const transitionResultSchema = z.object({
  order_id: z.string(),
  from_status: z.string(),
  status: z.string(),
  actor_role: z.string(),
});

const refundResultSchema = z.object({
  refund_id: z.string(),
  order_id: z.string(),
  payment_id: z.string(),
  status: z.string(),
  amount_paise: z.number(),
  journal_id: z.string().nullable(),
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
  const cleaned = base32.toUpperCase().replace(/=+$/g, "").replace(/\s+/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) {
      throw new Error(`Invalid base32 character: ${ch}`);
    }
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

function createScopedClient(url: string, key: string): TypedSupabaseClient {
  return createClient<TestDatabase, "public">(url, key, {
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
    ? "PostgreSQL Atomic RPCs, Inventory Locking, Ledger & RLS (Local Supabase)"
    : "PostgreSQL Atomic RPCs [SKIPPED: Local Supabase stack unreachable]",
  () => {
    const runTag = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
    const password = `TestPass!${runTag}`;

    let serviceClient: TypedSupabaseClient | undefined;
    let custAClient: TypedSupabaseClient | undefined;
    let custBClient: TypedSupabaseClient | undefined;
    let chefClient: TypedSupabaseClient | undefined;
    let adminAal1Client: TypedSupabaseClient | undefined;
    let adminAal2Client: TypedSupabaseClient | undefined;

    function requireClients() {
      if (
        !serviceClient ||
        !custAClient ||
        !custBClient ||
        !chefClient ||
        !adminAal1Client ||
        !adminAal2Client
      ) {
        throw new Error("Test clients were not initialized.");
      }
      return {
        serviceClient,
        custAClient,
        custBClient,
        chefClient,
        adminAal1Client,
        adminAal2Client,
      };
    }

    let custAId = "";
    let custBId = "";
    let chefId = "";
    let adminId = "";

    let localityId = "";
    let custAAddressId = "";
    let custBAddressId = "";
    let kitchenId = "";
    let scheduleId = "";
    let singleStockScheduleItemId = "";
    let multiStockScheduleItemId = "";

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

      const custA = await createAndSignIn("cust-a");
      const custB = await createAndSignIn("cust-b");
      const chef = await createAndSignIn("chef");
      const admin = await createAndSignIn("admin");

      custAId = custA.userId;
      custBId = custB.userId;
      chefId = chef.userId;
      adminId = admin.userId;

      custAClient = custA.client;
      custBClient = custB.client;
      chefClient = chef.client;
      adminAal1Client = admin.client;

      // Grant server-controlled roles via user_roles (never user_metadata).
      const { error: roleErr } = await svc.from("user_roles").insert([
        { profile_id: chefId, role: "chef" },
        { profile_id: adminId, role: "admin" },
      ]);
      if (roleErr) throw new Error(`Failed assigning roles: ${roleErr.message}`);

      // Create second independent admin session and upgrade it to real aal2 via GoTrue TOTP MFA.
      const aal2 = createScopedClient(localSupabase.url, localSupabase.anonKey);
      adminAal2Client = aal2;
      const { error: adminSignInErr } = await aal2.auth.signInWithPassword({
        email: admin.email,
        password,
      });
      if (adminSignInErr) throw new Error(`Admin aal2 signIn failed: ${adminSignInErr.message}`);

      const { data: enrolled, error: enrollErr } = await aal2.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `rpc-test-${runTag}`,
      });
      if (enrollErr || !enrolled || enrolled.type !== "totp") {
        throw new Error(`MFA enroll failed: ${enrollErr?.message ?? "unknown"}`);
      }

      const totpCode = generateTotpCode(enrolled.totp.secret);
      const { error: verifyMfaErr } = await aal2.auth.mfa.challengeAndVerify({
        factorId: enrolled.id,
        code: totpCode,
      });
      if (verifyMfaErr) {
        throw new Error(`MFA challengeAndVerify failed: ${verifyMfaErr.message}`);
      }

      // Seed isolated active locality, addresses, approved kitchen, items, and published schedule.
      const { data: loc, error: locErr } = await svc
        .from("localities")
        .insert({
          slug: `test-zone-${runTag}`,
          name: `Test Zone ${runTag}`,
          city: "Test City",
          pincodes: ["110001"],
          is_active: true,
        })
        .select()
        .single();
      if (locErr || !loc) throw new Error(`Locality insert failed: ${locErr?.message}`);
      localityId = loc.id;

      const { data: addrs, error: addrErr } = await svc
        .from("addresses")
        .insert([
          {
            profile_id: custAId,
            locality_id: localityId,
            label: "Home",
            recipient_name: "Customer A",
            recipient_phone: "+919876543210",
            line1: "Flat 101, Test Residency",
            landmark: "Near Main Park",
            pincode: "110001",
            is_default: true,
          },
          {
            profile_id: custBId,
            locality_id: localityId,
            label: "Home",
            recipient_name: "Customer B",
            recipient_phone: "+919876543211",
            line1: "Flat 202, Test Residency",
            landmark: "Near Main Gate",
            pincode: "110001",
            is_default: true,
          },
        ])
        .select();
      if (addrErr || !addrs || addrs.length !== 2) {
        throw new Error(`Address insert failed: ${addrErr?.message}`);
      }
      custAAddressId = addrs.find((a) => a.profile_id === custAId)?.id ?? "";
      custBAddressId = addrs.find((a) => a.profile_id === custBId)?.id ?? "";

      const { data: kit, error: kitErr } = await svc
        .from("kitchens")
        .insert({
          owner_profile_id: chefId,
          locality_id: localityId,
          slug: `test-kitchen-${runTag}`,
          display_name: `Test Kitchen ${runTag}`,
          status: "approved",
          is_accepting_orders: true,
          commission_bps: 1500,
        })
        .select()
        .single();
      if (kitErr || !kit) throw new Error(`Kitchen insert failed: ${kitErr?.message}`);
      kitchenId = kit.id;

      const { data: dishes, error: dishErr } = await svc
        .from("menu_items")
        .insert([
          {
            kitchen_id: kitchenId,
            name: "Limited Portion Thali",
            description: "Fresh single-portion meal for concurrency verification.",
            portion_description: "Serves 1 adult",
            category: "lunch",
            dietary_type: "veg",
            base_price_paise: 20000,
            packaging_fee_paise: 1000,
            is_active: true,
          },
          {
            kitchen_id: kitchenId,
            name: "Standard Home Thali",
            description: "Balanced lunch meal for payment and refund verification.",
            portion_description: "Serves 1 adult",
            category: "lunch",
            dietary_type: "veg",
            base_price_paise: 20000,
            packaging_fee_paise: 1000,
            is_active: true,
          },
        ])
        .select();
      if (dishErr || !dishes || dishes.length !== 2) {
        throw new Error(`Menu items insert failed: ${dishErr?.message}`);
      }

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

      const limitedDish = dishes.find((d) => d.name === "Limited Portion Thali");
      const standardDish = dishes.find((d) => d.name === "Standard Home Thali");
      if (!limitedDish || !standardDish) throw new Error("Missing created dishes");

      const { data: schedItems, error: siErr } = await svc
        .from("menu_schedule_items")
        .insert([
          {
            schedule_id: scheduleId,
            menu_item_id: limitedDish.id,
            total_portions: 1,
            max_per_order: 1,
          },
          {
            schedule_id: scheduleId,
            menu_item_id: standardDish.id,
            total_portions: 5,
            max_per_order: 5,
          },
        ])
        .select();
      if (siErr || !schedItems || schedItems.length !== 2) {
        throw new Error(`Schedule items insert failed: ${siErr?.message}`);
      }

      singleStockScheduleItemId =
        schedItems.find((item) => item.menu_item_id === limitedDish.id)?.id ?? "";
      multiStockScheduleItemId =
        schedItems.find((item) => item.menu_item_id === standardDish.id)?.id ?? "";
    }, 30000);

    afterAll(async () => {
      await Promise.allSettled([
        custAClient?.auth.signOut(),
        custBClient?.auth.signOut(),
        chefClient?.auth.signOut(),
        adminAal1Client?.auth.signOut(),
        adminAal2Client?.auth.signOut(),
      ]);
    });

    it("1. enforces atomic stock reservation under concurrency and idempotent replay", async () => {
      const { serviceClient: svc, custAClient: custA, custBClient: custB } = requireClients();
      const idemA = `idem-race-a-${runTag}`;
      const idemB = `idem-race-b-${runTag}`;

      const [resA, resB] = await Promise.all([
        custA.rpc("rpc_reserve_and_create_order", {
          p_kitchen_id: kitchenId,
          p_schedule_id: scheduleId,
          p_address_id: custAAddressId,
          p_items: [{ menu_schedule_item_id: singleStockScheduleItemId, quantity: 1 }],
          p_idempotency_key: idemA,
        }),
        custB.rpc("rpc_reserve_and_create_order", {
          p_kitchen_id: kitchenId,
          p_schedule_id: scheduleId,
          p_address_id: custBAddressId,
          p_items: [{ menu_schedule_item_id: singleStockScheduleItemId, quantity: 1 }],
          p_idempotency_key: idemB,
        }),
      ]);

      const successes = [resA, resB].filter((r) => r.error === null);
      const failures = [resA, resB].filter((r) => r.error !== null);

      expect(successes).toHaveLength(1);
      expect(failures).toHaveLength(1);
      expect(failures[0]?.error?.message).toMatch(/Insufficient stock/i);

      const winnerClient = resA.error === null ? custA : custB;
      const winnerAddress = resA.error === null ? custAAddressId : custBAddressId;
      const winnerIdem = resA.error === null ? idemA : idemB;
      const winnerData = reserveResultSchema.parse(successes[0]?.data);

      // Replaying the same idempotency key returns the exact same order without consuming extra stock.
      const replay = await winnerClient.rpc("rpc_reserve_and_create_order", {
        p_kitchen_id: kitchenId,
        p_schedule_id: scheduleId,
        p_address_id: winnerAddress,
        p_items: [{ menu_schedule_item_id: singleStockScheduleItemId, quantity: 1 }],
        p_idempotency_key: winnerIdem,
      });
      expect(replay.error).toBeNull();
      const replayData = reserveResultSchema.parse(replay.data);
      expect(replayData.order_id).toBe(winnerData.order_id);
      expect(replayData.idempotent_replay).toBe(true);

      const { data: stockRow, error: stockErr } = await svc
        .from("menu_schedule_items")
        .select("total_portions, reserved_portions, sold_portions")
        .eq("id", singleStockScheduleItemId)
        .single();
      expect(stockErr).toBeNull();
      expect(stockRow?.reserved_portions).toBe(1);
      expect(stockRow?.sold_portions).toBe(0);
    }, 30000);

    it("2. blocks duplicate UTRs & non-aal2 verification, and posts balanced PLATFORM_BANK ledger on aal2 verification", async () => {
      const {
        serviceClient: svc,
        custAClient: custA,
        custBClient: custB,
        adminAal1Client: aal1,
        adminAal2Client: aal2,
      } = requireClients();

      const order1Res = await custA.rpc("rpc_reserve_and_create_order", {
        p_kitchen_id: kitchenId,
        p_schedule_id: scheduleId,
        p_address_id: custAAddressId,
        p_items: [{ menu_schedule_item_id: multiStockScheduleItemId, quantity: 1 }],
        p_idempotency_key: `idem-upi-1-${runTag}`,
      });
      expect(order1Res.error).toBeNull();
      const order1 = reserveResultSchema.parse(order1Res.data);
      expect(order1.grand_total_paise).toBe(24000);
      expect(order1.platform_fee_paise).toBe(3000);
      expect(order1.kitchen_net_paise).toBe(17000);

      const order2Res = await custB.rpc("rpc_reserve_and_create_order", {
        p_kitchen_id: kitchenId,
        p_schedule_id: scheduleId,
        p_address_id: custBAddressId,
        p_items: [{ menu_schedule_item_id: multiStockScheduleItemId, quantity: 1 }],
        p_idempotency_key: `idem-upi-2-${runTag}`,
      });
      expect(order2Res.error).toBeNull();
      const order2 = reserveResultSchema.parse(order2Res.data);

      const sharedUtr = randomTwelveDigitUtr();

      // UTR submission changes payment to submitted while order remains awaiting_payment.
      const submit1 = await custA.rpc("rpc_submit_manual_upi_utr", {
        p_payment_id: order1.payment_id,
        p_utr: sharedUtr,
      });
      expect(submit1.error).toBeNull();
      const submit1Data = submitUtrResultSchema.parse(submit1.data);
      expect(submit1Data.payment_status).toBe("submitted");
      expect(submit1Data.order_status).toBe("awaiting_payment");

      // Duplicate UTR on another active payment is rejected.
      const submitDup = await custB.rpc("rpc_submit_manual_upi_utr", {
        p_payment_id: order2.payment_id,
        p_utr: sharedUtr,
      });
      expect(submitDup.error).not.toBeNull();

      // Admin without aal2 MFA (aal1 session) cannot verify manual UPI payments.
      const verifyAal1 = await aal1.rpc("rpc_verify_manual_upi_payment", {
        p_payment_id: order1.payment_id,
        p_decision: "verified",
        p_note: "Attempted verify without aal2",
      });
      expect(verifyAal1.error).not.toBeNull();
      expect(verifyAal1.error?.message).toMatch(/aal2/i);

      // Valid aal2 admin verification atomically updates payment, order, inventory commit, and ledger.
      const verifyAal2 = await aal2.rpc("rpc_verify_manual_upi_payment", {
        p_payment_id: order1.payment_id,
        p_decision: "verified",
        p_note: "Matched bank UPI credit reference",
      });
      expect(verifyAal2.error).toBeNull();
      const verifyData = verifyPaymentResultSchema.parse(verifyAal2.data);
      expect(verifyData.payment_status).toBe("verified");
      expect(verifyData.order_status).toBe("placed");
      expect(verifyData.journal_id).not.toBeNull();

      // Concurrent/duplicate verification attempt fails cleanly.
      const doubleVerify = await aal2.rpc("rpc_verify_manual_upi_payment", {
        p_payment_id: order1.payment_id,
        p_decision: "verified",
        p_note: "Duplicate verify check",
      });
      expect(doubleVerify.error).not.toBeNull();

      // Verify balanced PLATFORM_BANK ledger (zero PG_CLEARING or GATEWAY_FEE_EXPENSE).
      const { data: entries, error: ledgerErr } = await svc
        .from("ledger_entries")
        .select("account_code, direction, amount_paise")
        .eq("journal_id", verifyData.journal_id ?? "");
      expect(ledgerErr).toBeNull();
      expect(entries).toBeDefined();

      const debitSum = (entries ?? [])
        .filter((e) => e.direction === "debit")
        .reduce((acc, e) => acc + e.amount_paise, 0);
      const creditSum = (entries ?? [])
        .filter((e) => e.direction === "credit")
        .reduce((acc, e) => acc + e.amount_paise, 0);

      expect(debitSum).toBe(24000);
      expect(creditSum).toBe(24000);
      expect(
        entries?.some((e) => e.account_code === "PLATFORM_BANK" && e.direction === "debit")
      ).toBe(true);
      expect(entries?.some((e) => e.account_code === "PG_CLEARING")).toBe(false);
      expect(entries?.some((e) => e.account_code === "GATEWAY_FEE_EXPENSE")).toBe(false);

      // Clean up test orders via cancellation / expiry so multiStock portions stay accurate for subsequent tests.
      const cleanPlaced = await aal2.rpc("rpc_transition_order_status", {
        p_order_id: order1.order_id,
        p_to_status: "cancelled",
        p_reason: "Test 2 cleanup",
      });
      expect(cleanPlaced.error).toBeNull();

      const cleanUnpaid = await custB.rpc("rpc_transition_order_status", {
        p_order_id: order2.order_id,
        p_to_status: "cancelled",
        p_reason: "Test 2 unpaid cleanup",
      });
      expect(cleanUnpaid.error).toBeNull();
    }, 30000);

    it("3. releases inventory idempotently on cancellation and blocks duplicate release", async () => {
      const { serviceClient: svc, custAClient: custA, adminAal2Client: aal2 } = requireClients();

      const { data: baselineStock } = await svc
        .from("menu_schedule_items")
        .select("reserved_portions, sold_portions")
        .eq("id", multiStockScheduleItemId)
        .single();
      const baseSold = baselineStock?.sold_portions ?? 0;

      const orderRes = await custA.rpc("rpc_reserve_and_create_order", {
        p_kitchen_id: kitchenId,
        p_schedule_id: scheduleId,
        p_address_id: custAAddressId,
        p_items: [{ menu_schedule_item_id: multiStockScheduleItemId, quantity: 1 }],
        p_idempotency_key: `idem-cancel-${runTag}`,
      });
      expect(orderRes.error).toBeNull();
      const order = reserveResultSchema.parse(orderRes.data);

      const submitRes = await custA.rpc("rpc_submit_manual_upi_utr", {
        p_payment_id: order.payment_id,
        p_utr: randomTwelveDigitUtr(),
      });
      expect(submitRes.error).toBeNull();

      const verifyRes = await aal2.rpc("rpc_verify_manual_upi_payment", {
        p_payment_id: order.payment_id,
        p_decision: "verified",
        p_note: "Verified for idempotent cancellation test",
      });
      expect(verifyRes.error).toBeNull();

      const { data: committedStock } = await svc
        .from("menu_schedule_items")
        .select("reserved_portions, sold_portions")
        .eq("id", multiStockScheduleItemId)
        .single();
      expect(committedStock?.sold_portions).toBe(baseSold + 1);

      const cancelRes = await custA.rpc("rpc_transition_order_status", {
        p_order_id: order.order_id,
        p_to_status: "cancelled",
        p_reason: "Customer cancelled before acceptance",
      });
      expect(cancelRes.error).toBeNull();
      const cancelData = transitionResultSchema.parse(cancelRes.data);
      expect(cancelData.status).toBe("cancelled");

      // Duplicate cancellation transition fails and does not double-release stock.
      const duplicateCancel = await aal2.rpc("rpc_transition_order_status", {
        p_order_id: order.order_id,
        p_to_status: "cancelled",
        p_reason: "Duplicate cancel",
      });
      expect(duplicateCancel.error).not.toBeNull();

      const { data: afterCancelStock } = await svc
        .from("menu_schedule_items")
        .select("reserved_portions, sold_portions")
        .eq("id", multiStockScheduleItemId)
        .single();
      expect(afterCancelStock?.sold_portions).toBe(baseSold);

      const { data: releaseRows } = await svc
        .from("inventory_movements")
        .select("id, movement_type, quantity_delta")
        .eq("order_id", order.order_id)
        .eq("movement_type", "release");
      expect(releaseRows).toHaveLength(1);
      expect(releaseRows?.[0]?.quantity_delta).toBe(-1);
    }, 30000);

    it("4. enforces manual 4-state refund cap, capacity recovery on reject, and append-only immutability", async () => {
      const {
        serviceClient: svc,
        custAClient: custA,
        adminAal1Client: aal1,
        adminAal2Client: aal2,
      } = requireClients();

      const orderRes = await custA.rpc("rpc_reserve_and_create_order", {
        p_kitchen_id: kitchenId,
        p_schedule_id: scheduleId,
        p_address_id: custAAddressId,
        p_items: [{ menu_schedule_item_id: multiStockScheduleItemId, quantity: 1 }],
        p_idempotency_key: `idem-refund-${runTag}`,
      });
      expect(orderRes.error).toBeNull();
      const order = reserveResultSchema.parse(orderRes.data);

      const submitRes = await custA.rpc("rpc_submit_manual_upi_utr", {
        p_payment_id: order.payment_id,
        p_utr: randomTwelveDigitUtr(),
      });
      expect(submitRes.error).toBeNull();

      const verifyRes = await aal2.rpc("rpc_verify_manual_upi_payment", {
        p_payment_id: order.payment_id,
        p_decision: "verified",
        p_note: "Verified for manual refund test",
      });
      expect(verifyRes.error).toBeNull();

      // Request partial refund (10000 paise out of 24000 paise).
      const req1 = await custA.rpc("rpc_manage_manual_refund", {
        p_action: "request",
        p_order_id: order.order_id,
        p_amount_paise: 10000,
        p_reason_code: "quality_issue",
        p_reason_note: "Initial partial refund claim",
        p_idempotency_key: `refund-req-1-${runTag}`,
      });
      expect(req1.error).toBeNull();
      const r1Data = refundResultSchema.parse(req1.data);
      expect(r1Data.status).toBe("requested");

      // Over-refund attempt exceeding remaining 14000 paise fails cleanly.
      const overReq = await custA.rpc("rpc_manage_manual_refund", {
        p_action: "request",
        p_order_id: order.order_id,
        p_amount_paise: 15000,
        p_reason_code: "quality_issue",
        p_reason_note: "Exceeds captured payment cap",
        p_idempotency_key: `refund-over-${runTag}`,
      });
      expect(overReq.error).not.toBeNull();
      expect(overReq.error?.message).toMatch(/exceeds? verified payment amount/i);

      // Non-aal2 admin cannot approve or reject refunds.
      const aal1Reject = await aal1.rpc("rpc_manage_manual_refund", {
        p_action: "reject",
        p_refund_id: r1Data.refund_id,
        p_admin_notes: "Attempted without aal2",
      });
      expect(aal1Reject.error).not.toBeNull();

      // Rejecting r1 releases full 24000 paise capacity for a full replacement refund.
      const rej1 = await aal2.rpc("rpc_manage_manual_refund", {
        p_action: "reject",
        p_refund_id: r1Data.refund_id,
        p_admin_notes: "Replacing partial claim with full refund",
      });
      expect(rej1.error).toBeNull();
      expect(refundResultSchema.parse(rej1.data).status).toBe("rejected");

      const reqFull = await custA.rpc("rpc_manage_manual_refund", {
        p_action: "request",
        p_order_id: order.order_id,
        p_amount_paise: 24000,
        p_reason_code: "customer_cancelled",
        p_reason_note: "Full manual refund request after capacity release",
        p_idempotency_key: `refund-full-${runTag}`,
      });
      expect(reqFull.error).toBeNull();
      const fullRefund = refundResultSchema.parse(reqFull.data);

      // Manual FSM: requested -> approved -> processed (requires external_refund_reference).
      const appFull = await aal2.rpc("rpc_manage_manual_refund", {
        p_action: "approve",
        p_refund_id: fullRefund.refund_id,
        p_admin_notes: "Approved by aal2 admin",
      });
      expect(appFull.error).toBeNull();
      const appData = refundResultSchema.parse(appFull.data);
      expect(appData.status).toBe("approved");
      expect(appData.journal_id).not.toBeNull();

      const missingExtRef = await aal2.rpc("rpc_manage_manual_refund", {
        p_action: "process",
        p_refund_id: fullRefund.refund_id,
        p_external_refund_reference: "   ",
        p_admin_notes: "Missing external bank reference",
      });
      expect(missingExtRef.error).not.toBeNull();

      const procFull = await aal2.rpc("rpc_manage_manual_refund", {
        p_action: "process",
        p_refund_id: fullRefund.refund_id,
        p_external_refund_reference: `BANK-REF-${runTag}`,
        p_admin_notes: "Manual bank payout completed",
      });
      expect(procFull.error).toBeNull();
      const procData = refundResultSchema.parse(procFull.data);
      expect(procData.status).toBe("processed");
      expect(procData.journal_id).not.toBeNull();

      // Verify refund ledger entries use CUSTOMER_REFUND_PAYABLE + PLATFORM_BANK (never PG_CLEARING).
      const { data: procLedger } = await svc
        .from("ledger_entries")
        .select("account_code, direction, amount_paise")
        .eq("journal_id", procData.journal_id ?? "");
      expect(
        procLedger?.some(
          (e) => e.account_code === "CUSTOMER_REFUND_PAYABLE" && e.direction === "debit"
        )
      ).toBe(true);
      expect(
        procLedger?.some((e) => e.account_code === "PLATFORM_BANK" && e.direction === "credit")
      ).toBe(true);
      expect(procLedger?.some((e) => e.account_code === "PG_CLEARING")).toBe(false);

      // Verify append-only immutability triggers block UPDATE & DELETE even via service role.
      const { error: updLedgerErr } = await svc
        .from("ledger_entries")
        .update({ amount_paise: 1 })
        .eq("journal_id", procData.journal_id ?? "");
      expect(updLedgerErr).not.toBeNull();
      expect(updLedgerErr?.message).toMatch(/append-only/i);

      const { error: delLedgerErr } = await svc
        .from("ledger_entries")
        .delete()
        .eq("journal_id", procData.journal_id ?? "");
      expect(delLedgerErr).not.toBeNull();
      expect(delLedgerErr?.message).toMatch(/append-only/i);

      const { error: updAuditErr } = await svc
        .from("audit_logs")
        .update({ action: "tampered" })
        .eq("entity_id", fullRefund.refund_id);
      expect(updAuditErr).not.toBeNull();
      expect(updAuditErr?.message).toMatch(/append-only/i);

      const { error: delAuditErr } = await svc
        .from("audit_logs")
        .delete()
        .eq("entity_id", fullRefund.refund_id);
      expect(delAuditErr).not.toBeNull();
      expect(delAuditErr?.message).toMatch(/append-only/i);
    }, 30000);
  }
);
