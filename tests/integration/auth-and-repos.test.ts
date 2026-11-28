// tests/integration/auth-and-repos.test.ts
// Live PostgreSQL integration tests for live-DB authorize() checks (including aal2 MFA)
// and thin typed repositories against Local Supabase (skipping gracefully if unreachable).

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors/app-error";
import { authorize } from "@/server/auth/authorize";
import {
  getOrderByIdWithItems,
  getPaymentByOrderId,
  getPublicRuntimeConfigs,
  reserveAndCreateOrder,
  submitManualUpiUtr,
  verifyManualUpiPayment,
} from "@/server/data/repositories";

import type { Database } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

interface LocalSupabaseEnv {
  readonly url: string;
  readonly anonKey: string;
  readonly serviceRoleKey: string;
}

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
  return createClient<Database>(url, key, {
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
    ? "Live-DB authorize() & Typed Repositories (Local Supabase)"
    : "Live-DB authorize() & Typed Repositories [SKIPPED: Local Supabase unreachable]",
  () => {
    const runTag = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
    const password = `RepoPass!${runTag}`;

    let serviceClient: TypedSupabaseClient | undefined;
    let anonClient: TypedSupabaseClient | undefined;
    let custClient: TypedSupabaseClient | undefined;
    let inactiveClient: TypedSupabaseClient | undefined;
    let chefClient: TypedSupabaseClient | undefined;
    let adminAal1Client: TypedSupabaseClient | undefined;
    let adminAal2Client: TypedSupabaseClient | undefined;

    let custId = "";
    let inactiveId = "";
    let chefId = "";
    let adminId = "";

    let localityId = "";
    let custAddressId = "";
    let kitchenId = "";
    let scheduleId = "";
    let scheduleItemId = "";

    function requireClients() {
      if (
        !serviceClient ||
        !anonClient ||
        !custClient ||
        !inactiveClient ||
        !chefClient ||
        !adminAal1Client ||
        !adminAal2Client
      ) {
        throw new Error("Test clients were not initialized.");
      }
      return {
        serviceClient,
        anonClient,
        custClient,
        inactiveClient,
        chefClient,
        adminAal1Client,
        adminAal2Client,
      };
    }

    beforeAll(async () => {
      if (!localSupabase) return;

      const svc = createScopedClient(localSupabase.url, localSupabase.serviceRoleKey);
      serviceClient = svc;
      anonClient = createScopedClient(localSupabase.url, localSupabase.anonKey);

      const createAndSignIn = async (prefix: string) => {
        const email = `${prefix}-${runTag}@repo-integration.test`;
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

      const cust = await createAndSignIn("repo-cust");
      const inactive = await createAndSignIn("repo-inactive");
      const chef = await createAndSignIn("repo-chef");

      const adminEmail = `repo-admin-${runTag}@repo-integration.test`;
      const { data: createdAdmin, error: createAdminErr } = await svc.auth.admin.createUser({
        email: adminEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: `repo-admin ${runTag}` },
      });
      if (createAdminErr || !createdAdmin.user) {
        throw new Error(`Failed creating user repo-admin: ${createAdminErr?.message ?? "unknown"}`);
      }

      custId = cust.userId;
      inactiveId = inactive.userId;
      chefId = chef.userId;
      adminId = createdAdmin.user.id;

      custClient = cust.client;
      inactiveClient = inactive.client;
      chefClient = chef.client;

      // Deactivate user via live profiles.is_active = false while JWT remains valid.
      const { error: deactivateErr } = await svc
        .from("profiles")
        .update({ is_active: false })
        .eq("id", inactiveId);
      if (deactivateErr) throw new Error(`Failed deactivating profile: ${deactivateErr.message}`);

      const { error: roleErr } = await svc.from("user_roles").insert([
        { profile_id: chefId, role: "chef" },
        { profile_id: adminId, role: "admin" },
      ]);
      if (roleErr) throw new Error(`Failed assigning roles: ${roleErr.message}`);

      // Enroll and verify TOTP MFA on the admin session first (which revokes prior aal1 sessions),
      // then establish a separate password-only aal1 session for the same admin user.
      const aal2 = createScopedClient(localSupabase.url, localSupabase.anonKey);
      adminAal2Client = aal2;
      const { error: adminSignInErr } = await aal2.auth.signInWithPassword({
        email: adminEmail,
        password,
      });
      if (adminSignInErr) throw new Error(`Admin signIn failed: ${adminSignInErr.message}`);

      const { data: enrolled, error: enrollErr } = await aal2.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `auth-repo-test-${runTag}`,
      });
      if (enrollErr || !enrolled || enrolled.type !== "totp") {
        throw new Error(`MFA enroll failed: ${enrollErr?.message ?? "unknown"}`);
      }

      const { error: verifyMfaErr } = await aal2.auth.mfa.challengeAndVerify({
        factorId: enrolled.id,
        code: generateTotpCode(enrolled.totp.secret),
      });
      if (verifyMfaErr) throw new Error(`MFA verify failed: ${verifyMfaErr.message}`);

      const aal1 = createScopedClient(localSupabase.url, localSupabase.anonKey);
      const { error: aal1SignInErr } = await aal1.auth.signInWithPassword({
        email: adminEmail,
        password,
      });
      if (aal1SignInErr) throw new Error(`Admin aal1 signIn failed: ${aal1SignInErr.message}`);
      adminAal1Client = aal1;

      const { data: loc, error: locErr } = await svc
        .from("localities")
        .insert({
          slug: `repo-zone-${runTag}`,
          name: `Repo Zone ${runTag}`,
          city: "Test City",
          pincodes: ["110001"],
          is_active: true,
        })
        .select()
        .single();
      if (locErr || !loc) throw new Error(`Locality insert failed: ${locErr?.message}`);
      localityId = loc.id;

      const { data: addr, error: addrErr } = await svc
        .from("addresses")
        .insert({
          profile_id: custId,
          locality_id: localityId,
          label: "Home",
          recipient_name: "Repo Customer",
          recipient_phone: "+919876543210",
          line1: "Flat 301, Repo Residency",
          landmark: "Near Central Park",
          pincode: "110001",
          is_default: true,
        })
        .select()
        .single();
      if (addrErr || !addr) throw new Error(`Address insert failed: ${addrErr?.message}`);
      custAddressId = addr.id;

      const { data: kit, error: kitErr } = await svc
        .from("kitchens")
        .insert({
          owner_profile_id: chefId,
          locality_id: localityId,
          slug: `repo-kitchen-${runTag}`,
          display_name: `Repo Kitchen ${runTag}`,
          status: "approved",
          is_accepting_orders: true,
          commission_bps: 1500,
        })
        .select()
        .single();
      if (kitErr || !kit) throw new Error(`Kitchen insert failed: ${kitErr?.message}`);
      kitchenId = kit.id;

      const { data: dish, error: dishErr } = await svc
        .from("menu_items")
        .insert({
          kitchen_id: kitchenId,
          name: "Repo Verification Thali",
          description: "Homestyle meal verifying typed server repositories.",
          portion_description: "Serves 1 adult",
          category: "lunch",
          dietary_type: "veg",
          base_price_paise: 20000,
          packaging_fee_paise: 1000,
          is_active: true,
        })
        .select()
        .single();
      if (dishErr || !dish) throw new Error(`Menu item insert failed: ${dishErr?.message}`);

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
          total_portions: 5,
          max_per_order: 3,
        })
        .select()
        .single();
      if (siErr || !schedItem) throw new Error(`Schedule item insert failed: ${siErr?.message}`);
      scheduleItemId = schedItem.id;
    }, 30000);

    afterAll(async () => {
      await Promise.allSettled([
        custClient?.auth.signOut(),
        inactiveClient?.auth.signOut(),
        chefClient?.auth.signOut(),
        adminAal1Client?.auth.signOut(),
        adminAal2Client?.auth.signOut(),
      ]);
    });

    it("authorize() rejects unauthenticated, inactive, missing-role, and aal1 admins, and accepts aal2 admin", async () => {
      const {
        anonClient: anon,
        inactiveClient: inactive,
        custClient: cust,
        adminAal1Client: aal1,
        adminAal2Client: aal2,
      } = requireClients();

      await expect(authorize({ client: anon })).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });

      await expect(authorize({ client: inactive })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });

      await expect(authorize({ requiredRole: "chef", client: cust })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });

      await expect(authorize({ requiredRole: "admin", client: aal1 })).rejects.toMatchObject({
        code: "MFA_REQUIRED",
      });

      await expect(authorize({ requireAdminAal2: true, client: aal1 })).rejects.toMatchObject({
        code: "MFA_REQUIRED",
      });

      const actor = await authorize({ requiredRole: "admin", client: aal2 });
      expect(actor.userId).toBe(adminId);
      expect(actor.aal).toBe("aal2");
      expect(actor.roles).toContain("admin");
    }, 30000);

    it("typed repositories execute operations, reserve order, submit UTR, and verify manual UPI against live DB", async () => {
      const { anonClient: anon, custClient: cust, adminAal2Client: aal2 } = requireClients();

      const publicConfigs = await getPublicRuntimeConfigs(anon);
      const keys = publicConfigs.map((c) => c.key);
      expect(keys).toContain("app.name");
      expect(keys).not.toContain("commissionBps");
      expect(keys).not.toContain("foodTaxBps");

      const created = await reserveAndCreateOrder(cust, {
        kitchenId,
        scheduleId,
        addressId: custAddressId,
        items: [{ menuScheduleItemId: scheduleItemId, quantity: 1 }],
        idempotencyKey: `repo-order-${runTag}`,
      });
      expect(created.status).toBe("awaiting_payment");
      expect(created.grand_total_paise).toBe(24000);

      const loadedOrder = await getOrderByIdWithItems(cust, created.order_id);
      expect(loadedOrder?.id).toBe(created.order_id);
      expect(loadedOrder?.order_items).toHaveLength(1);

      const utr = randomTwelveDigitUtr();
      const submitted = await submitManualUpiUtr(cust, {
        paymentId: created.payment_id,
        utr,
      });
      expect(submitted.payment_status).toBe("submitted");
      expect(submitted.order_status).toBe("awaiting_payment");

      // Customer calling verifyManualUpiPayment via typed repo maps cleanly to MFA_REQUIRED / FORBIDDEN.
      await expect(
        verifyManualUpiPayment(cust, {
          paymentId: created.payment_id,
          decision: "verified",
          note: "Customer self verify attempt",
        })
      ).rejects.toBeInstanceOf(AppError);

      const verified = await verifyManualUpiPayment(aal2, {
        paymentId: created.payment_id,
        decision: "verified",
        note: "Verified by aal2 admin repository test",
      });
      expect(verified.payment_status).toBe("verified");
      expect(verified.order_status).toBe("placed");
      expect(verified.journal_id).not.toBeNull();

      const paymentRow = await getPaymentByOrderId(cust, created.order_id);
      expect(paymentRow?.status).toBe("verified");
      expect(paymentRow?.submitted_utr).toBe(utr);
    }, 30000);
  }
);
