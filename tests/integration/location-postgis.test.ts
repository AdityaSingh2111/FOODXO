// tests/integration/location-postgis.test.ts
// Live PostgreSQL + PostGIS integration tests verifying radius RPC matching, distance ordering,
// far-coordinate exclusion, and location_demand_waitlist RLS enforcement.

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

import { seedDevDemo } from "../../scripts/seed-dev-demo";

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
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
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
    candidates.push(
      path.join(
        process.platform === "win32" ? process.env.USERPROFILE : "",
        "scoop",
        "shims",
        "supabase.exe"
      )
    );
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
  if (!url || !anonKey || !serviceRoleKey) return null;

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

function createScopedClient(url: string, key: string): TypedClient {
  return createClient<Database, "public">(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

const localSupabase = await resolveLocalSupabaseEnv();

describe.skipIf(!localSupabase)(
  localSupabase
    ? "PostGIS Radius Discovery RPC & Demand Waitlist RLS (Local Supabase)"
    : "PostGIS Radius Discovery [SKIPPED: Local Supabase unreachable]",
  () => {
    const runTag = crypto.randomUUID().slice(0, 8);
    const createdWaitlistIds: string[] = [];
    let anonClient: TypedClient;
    let svcClient: TypedClient;

    beforeAll(async () => {
      if (!localSupabase) return;
      await seedDevDemo(localSupabase);
      anonClient = createScopedClient(localSupabase.url, localSupabase.anonKey);
      svcClient = createScopedClient(localSupabase.url, localSupabase.serviceRoleKey);
    }, 30000);

    afterAll(async () => {
      if (!localSupabase || createdWaitlistIds.length === 0) return;
      await svcClient.from("location_demand_waitlist").delete().in("id", createdWaitlistIds);
    });

    it("returns in-radius demo kitchens with accurate distance_km ordered nearest-first and excludes far coordinates", async () => {
      // Near Tiffin Ghar Kitchen (28.6139, 77.2090) -> ~1.33 km away, inside 5 km radius; Spice Hearth is >6 km away.
      const { data: nearRows, error: nearErr } = await anonClient.rpc(
        "list_nearby_active_kitchens",
        {
          p_lat: 28.6229,
          p_lng: 77.218,
          p_limit: 30,
        }
      );
      expect(nearErr).toBeNull();
      const tiffin = nearRows?.find((row) => row.slug === "tiffin-ghar-demo");
      expect(tiffin).toBeDefined();
      expect(Number(tiffin?.distance_km)).toBeGreaterThan(0.8);
      expect(Number(tiffin?.distance_km)).toBeLessThan(2.0);
      expect(nearRows?.some((row) => row.slug === "spice-hearth-demo")).toBe(false);

      // Midpoint between both demo kitchens (~3.0 km from each) -> both returned ordered nearest-first.
      const { data: midRows, error: midErr } = await anonClient.rpc("list_nearby_active_kitchens", {
        p_lat: 28.587,
        p_lng: 77.208,
        p_limit: 30,
      });
      expect(midErr).toBeNull();
      expect(midRows?.some((row) => row.slug === "tiffin-ghar-demo")).toBe(true);
      expect(midRows?.some((row) => row.slug === "spice-hearth-demo")).toBe(true);
      const distances = (midRows ?? []).map((row) => Number(row.distance_km));
      expect(distances).toEqual([...distances].sort((a, b) => a - b));

      // Far-away coordinates (Mumbai) -> 0 rows returned.
      const { data: farRows, error: farErr } = await anonClient.rpc("list_nearby_active_kitchens", {
        p_lat: 19.076,
        p_lng: 72.8777,
        p_limit: 30,
      });
      expect(farErr).toBeNull();
      expect(farRows).toEqual([]);
    });

    it("enforces location_demand_waitlist RLS: allows validated inserts and blocks non-admin SELECTs", async () => {
      const guestEmail = `waitlist-${runTag}@integration.test`;
      const rowId = crypto.randomUUID();
      createdWaitlistIds.push(rowId);

      // Anon insert with valid email & null user_id succeeds.
      const { error: anonInsertErr } = await anonClient.from("location_demand_waitlist").insert({
        id: rowId,
        user_id: null,
        contact_email: guestEmail,
        latitude: 19.076,
        longitude: 72.8777,
        area_label: "Marine Lines, Mumbai",
        postal_code: "400020",
      });
      expect(anonInsertErr).toBeNull();

      // Anon attempting to spoof user_id is rejected by RLS.
      const { error: spoofErr } = await anonClient.from("location_demand_waitlist").insert({
        user_id: crypto.randomUUID(),
        contact_email: guestEmail,
        latitude: 19.076,
        longitude: 72.8777,
        area_label: "Spoofed Area",
      });
      expect(spoofErr).not.toBeNull();

      // Anon SELECT returns 0 rows (blocked by RLS).
      const { data: anonSelect, error: anonSelErr } = await anonClient
        .from("location_demand_waitlist")
        .select("id")
        .eq("id", rowId);
      expect(anonSelErr).toBeNull();
      expect(anonSelect).toEqual([]);

      // Authenticated non-admin customer SELECT also returns 0 rows.
      const custClient = createScopedClient(localSupabase!.url, localSupabase!.anonKey);
      const { error: signInErr } = await custClient.auth.signInWithPassword({
        email: "customer@demo.local",
        password: "Password123!",
      });
      expect(signInErr).toBeNull();
      const { data: custSelect } = await custClient
        .from("location_demand_waitlist")
        .select("id")
        .eq("id", rowId);
      expect(custSelect).toEqual([]);
      await custClient.auth.signOut();

      // Service role confirms row persisted cleanly.
      const { data: svcRows } = await svcClient
        .from("location_demand_waitlist")
        .select("id, contact_email, area_label")
        .eq("id", rowId);
      expect(svcRows).toHaveLength(1);
      expect(svcRows?.[0]?.contact_email).toBe(guestEmail);
    });

    it("enforces 1 waitlist request per account per area via RPC while allowing different areas", async () => {
      const custClient = createScopedClient(localSupabase!.url, localSupabase!.anonKey);
      const { error: signInErr } = await custClient.auth.signInWithPassword({
        email: "customer@demo.local",
        password: "Password123!",
      });
      expect(signInErr).toBeNull();

      try {
        const areaA = `Waitlist Area A ${runTag}`;
        const areaB = `Waitlist Area B ${runTag}`;

        const firstRes = await custClient.rpc("submit_location_demand_waitlist", {
          p_latitude: 19.076,
          p_longitude: 72.8777,
          p_area_label: areaA,
          p_postal_code: "400020",
          p_contact_email: "customer@demo.local",
        });
        expect(firstRes.error).toBeNull();
        const firstParsed = z
          .object({ id: z.string().uuid(), area_label: z.string() })
          .parse(firstRes.data);
        createdWaitlistIds.push(firstParsed.id);

        const hasAreaA = await custClient.rpc("has_location_demand_waitlist_request", {
          p_area_label: `  ${areaA.toLowerCase()}  `,
          p_postal_code: "400020",
        });
        expect(hasAreaA.error).toBeNull();
        expect(hasAreaA.data).toBe(true);

        // Duplicate request from the same account in the same area (even with another email) fails.
        const dupRes = await custClient.rpc("submit_location_demand_waitlist", {
          p_latitude: 19.0761,
          p_longitude: 72.8778,
          p_area_label: areaA,
          p_postal_code: "400020",
          p_contact_email: `alt-${runTag}@demo.local`,
        });
        expect(dupRes.error).not.toBeNull();

        // Different area for the same account succeeds.
        const secondAreaRes = await custClient.rpc("submit_location_demand_waitlist", {
          p_latitude: 19.0596,
          p_longitude: 72.8295,
          p_area_label: areaB,
          p_postal_code: "400050",
          p_contact_email: "customer@demo.local",
        });
        expect(secondAreaRes.error).toBeNull();
        const secondParsed = z
          .object({ id: z.string().uuid(), area_label: z.string() })
          .parse(secondAreaRes.data);
        createdWaitlistIds.push(secondParsed.id);

        const hasUnrequested = await custClient.rpc("has_location_demand_waitlist_request", {
          p_area_label: `Unrequested Area ${runTag}`,
          p_postal_code: "400001",
        });
        expect(hasUnrequested.error).toBeNull();
        expect(hasUnrequested.data).toBe(false);
      } finally {
        await custClient.auth.signOut();
      }
    });
  }
);
