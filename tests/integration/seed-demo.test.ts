// tests/integration/seed-demo.test.ts
// Verifies loopback safety guard and end-to-end idempotency of scripts/seed-dev-demo.ts
// against the live local Supabase PostgreSQL stack.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

import {
  DEMO_KITCHENS,
  DEMO_LOCALITIES,
  DEMO_ORDER_KEYS,
  assertLocalLoopbackUrl,
  seedDevDemo,
} from "../../scripts/seed-dev-demo";

import type { Database } from "@/server/data/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

type TypedClient = SupabaseClient<Database, "public">;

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

function createServiceClient(url: string, serviceRoleKey: string): TypedClient {
  return createClient<Database, "public">(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

describe("seed-dev-demo safety guard", () => {
  it("refuses non-loopback Supabase URLs and permits localhost / 127.0.0.1", () => {
    expect(assertLocalLoopbackUrl("http://127.0.0.1:54321")).toBe("http://127.0.0.1:54321");
    expect(assertLocalLoopbackUrl("http://localhost:54321/")).toBe("http://localhost:54321");

    expect(() => assertLocalLoopbackUrl("https://prodproject.supabase.co")).toThrow(
      /SAFETY ABORT/i
    );
    expect(() => assertLocalLoopbackUrl("https://staging.example.com")).toThrow(/SAFETY ABORT/i);
  });
});

const localSupabase = await resolveLocalSupabaseEnv();

describe.skipIf(!localSupabase)(
  localSupabase
    ? "Repeatable Demo Seed Idempotency (Local Supabase)"
    : "Repeatable Demo Seed Idempotency [SKIPPED: Local Supabase unreachable]",
  () => {
    it("seeds test accounts, active localities, verified kitchens, future schedules, and sample orders idempotently across back-to-back runs", async () => {
      if (!localSupabase) return;

      const firstRun = await seedDevDemo(localSupabase);
      const secondRun = await seedDevDemo(localSupabase);

      expect(secondRun.users.map((u) => u.id)).toEqual(firstRun.users.map((u) => u.id));
      expect(secondRun.localities.map((l) => l.id)).toEqual(firstRun.localities.map((l) => l.id));
      expect(secondRun.kitchens.map((k) => k.id)).toEqual(firstRun.kitchens.map((k) => k.id));
      expect(secondRun.orders).toEqual(firstRun.orders);

      const svc = createServiceClient(localSupabase.url, localSupabase.serviceRoleKey);

      // Localities remain active without duplicates.
      const { data: localities } = await svc
        .from("localities")
        .select("id, slug, is_active")
        .in(
          "slug",
          DEMO_LOCALITIES.map((l) => l.slug)
        );
      expect(localities).toHaveLength(2);
      expect(localities?.every((l) => l.is_active)).toBe(true);

      // Verified kitchens + exact dish counts (no duplicated dishes on repeat runs).
      const { data: kitchens } = await svc
        .from("kitchens")
        .select("id, slug, status, is_accepting_orders")
        .in(
          "slug",
          DEMO_KITCHENS.map((k) => k.slug)
        );
      expect(kitchens).toHaveLength(2);
      expect(kitchens?.every((k) => k.status === "approved" && k.is_accepting_orders)).toBe(true);

      for (const spec of DEMO_KITCHENS) {
        const kitchen = kitchens?.find((k) => k.slug === spec.slug);
        const { data: items } = await svc
          .from("menu_items")
          .select("id")
          .eq("kitchen_id", kitchen?.id ?? "");
        expect(items).toHaveLength(spec.dishes.length);

        const { data: schedules } = await svc
          .from("menu_schedules")
          .select("id, status, order_cutoff_at")
          .eq("kitchen_id", kitchen?.id ?? "")
          .eq("status", "published");
        expect((schedules ?? []).length).toBeGreaterThanOrEqual(4);
        const nowMs = Date.now();
        expect(schedules?.every((s) => Date.parse(s.order_cutoff_at) > nowMs)).toBe(true);
      }

      // Customer saved addresses remain exactly 2 without duplicates.
      const demoCustomer = secondRun.users.find((u) => u.email === "customer@demo.local");
      const { data: addresses } = await svc
        .from("addresses")
        .select("id, is_default")
        .eq("profile_id", demoCustomer?.id ?? "");
      expect(addresses).toHaveLength(2);
      expect(addresses?.filter((a) => a.is_default)).toHaveLength(1);

      // Sample orders retain expected lifecycle states & UTR submission.
      const { data: orders } = await svc
        .from("orders")
        .select("id, idempotency_key, status")
        .in("idempotency_key", [
          DEMO_ORDER_KEYS.awaitingUtr,
          DEMO_ORDER_KEYS.placed,
          DEMO_ORDER_KEYS.delivered,
        ]);
      expect(orders).toHaveLength(3);
      const statusByKey = Object.fromEntries(
        (orders ?? []).map((row) => [row.idempotency_key, row.status])
      );
      expect(statusByKey[DEMO_ORDER_KEYS.awaitingUtr]).toBe("awaiting_payment");
      expect(statusByKey[DEMO_ORDER_KEYS.placed]).toBe("placed");
      expect(statusByKey[DEMO_ORDER_KEYS.delivered]).toBe("delivered");

      const { data: awaitingPayment } = await svc
        .from("payments")
        .select("status, submitted_utr")
        .eq("order_id", secondRun.orders.awaitingPaymentOrderId)
        .single();
      expect(awaitingPayment?.status).toBe("submitted");
      expect(awaitingPayment?.submitted_utr).toBe("123456789012");

      // Public manual UPI instructions & zero tax bps verified in runtime_configs.
      const { data: configs } = await svc
        .from("runtime_configs")
        .select("key, value, is_public")
        .in("key", [
          "upi.merchantVpa",
          "upi.payeeName",
          "deliveryFeePaise",
          "freeDeliveryThresholdPaise",
          "foodTaxBps",
          "deliveryTaxBps",
        ]);
      const cfgMap = Object.fromEntries((configs ?? []).map((c) => [c.key, c]));
      expect(cfgMap["upi.merchantVpa"]?.value).toBe("demo-merchant@upi");
      expect(cfgMap["upi.merchantVpa"]?.is_public).toBe(true);
      expect(cfgMap["foodTaxBps"]?.value).toBe(0);
      expect(cfgMap["deliveryTaxBps"]?.value).toBe(0);
    }, 30000);
  }
);
