// scripts/seed-dev-demo.ts
// Idempotent local development seed script populating test users, localities, verified kitchens,
// future IST schedules, and sample orders across awaiting_payment, placed, and delivered states.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "@supabase/supabase-js";

import { ensureSamplePartnerAndPrepFixtures } from "./seed-dev-partner.mjs";
import { ensureSampleSubscriptions } from "./seed-dev-subscriptions.mjs";

import type { Database } from "../src/server/data/database.types";
import type { SupabaseClient, User } from "@supabase/supabase-js";

type TypedClient = SupabaseClient<Database, "public">;
type UserRole = Database["public"]["Enums"]["user_role"];
type MealSlot = "breakfast" | "lunch" | "snacks" | "dinner";
type DietaryType = "veg" | "egg" | "non_veg";

export const DEMO_PASSWORD = "Password123!";

export const DEMO_ACCOUNTS = [
  {
    key: "customer",
    email: "customer@demo.local",
    fullName: "Aarav Customer (Demo)",
    phoneE164: "+919876543210",
    roles: ["customer"] as readonly UserRole[],
  },
  {
    key: "chef",
    email: "chef@demo.local",
    fullName: "Meera Chef (Demo)",
    phoneE164: "+919876543211",
    roles: ["customer", "chef"] as readonly UserRole[],
  },
  {
    key: "chef2",
    email: "chef2@demo.local",
    fullName: "Kabir Chef (Demo)",
    phoneE164: "+919876543212",
    roles: ["customer", "chef"] as readonly UserRole[],
  },
  {
    key: "admin",
    email: "admin@demo.local",
    fullName: "Neha Admin (Demo)",
    phoneE164: "+919876543213",
    roles: ["customer", "admin"] as readonly UserRole[],
  },
] as const;

export const DEMO_LOCALITIES = [
  {
    slug: "central-sector-demo",
    name: "Central Sector Demo",
    city: "New Delhi",
    stateName: "Delhi",
    pincodes: ["110011", "110012"],
  },
  {
    slug: "green-park-demo",
    name: "Green Park Demo",
    city: "New Delhi",
    stateName: "Delhi",
    pincodes: ["110016", "110017"],
  },
] as const;

export const DEMO_KITCHENS = [
  {
    slug: "tiffin-ghar-demo",
    ownerEmail: "chef@demo.local",
    localitySlug: "central-sector-demo",
    displayName: "Tiffin Ghar Kitchen",
    description:
      "Slow-simmered homestyle vegetarian breakfasts, lunches, and tiffins packed fresh daily (~30 min prep).",
    fssaiNumber: "13326011000421",
    isPureVeg: true,
    commissionBps: 1500,
    latitude: 28.6139,
    longitude: 77.209,
    deliveryRadiusKm: 5.0,
    dishes: [
      {
        name: "Poha, Sprouts & Masala Chai Box",
        description:
          "Flattened-rice kanda poha tempered with curry leaves and peanuts, moong sprouts salad, and masala chai.",
        portionDescription: "Serves 1 full breakfast box (380g)",
        category: "breakfast" as MealSlot,
        dietaryType: "veg" as DietaryType,
        allergenTags: ["peanuts", "dairy"],
        basePricePaise: 9500,
        packagingFeePaise: 1000,
        photoUrl: "/images/meals/aloo-paratha.jpg",
      },
      {
        name: "Rajma Chawal Comfort Bowl",
        description:
          "Overnight-soaked Kashmiri kidney beans simmered in ginger-tomato gravy with jeera rice.",
        portionDescription: "Serves 1 generous portion (450g)",
        category: "lunch" as MealSlot,
        dietaryType: "veg" as DietaryType,
        allergenTags: ["dairy"],
        basePricePaise: 14000,
        packagingFeePaise: 1000,
        photoUrl: "/images/meals/rajma-chawal.jpg",
      },
      {
        name: "Homestyle Dal Tadka & Phulka Thali",
        description:
          "Yellow toor dal finished with roasted cumin tadka, 3 whole-wheat phulkas, and slaw.",
        portionDescription: "Full thali meal box",
        category: "lunch" as MealSlot,
        dietaryType: "veg" as DietaryType,
        allergenTags: ["gluten", "dairy"],
        basePricePaise: 16000,
        packagingFeePaise: 1500,
        photoUrl: "/images/meals/dal-tadka-roti.jpg",
      },
      {
        name: "Palak Paneer & Phulka Dinner Thali",
        description:
          "Fresh spinach and cottage cheese gravy paired with 3 whole-wheat phulkas and jeera rice.",
        portionDescription: "Full dinner thali (480g)",
        category: "dinner" as MealSlot,
        dietaryType: "veg" as DietaryType,
        allergenTags: ["dairy", "gluten"],
        basePricePaise: 17500,
        packagingFeePaise: 1500,
        photoUrl: "/images/meals/paneer-lababdar.jpg",
      },
      {
        name: "Jeera Aloo & Moong Khichdi",
        description:
          "Light tempered moong-rice khichdi paired with crispy baby potato fry and curd.",
        portionDescription: "Comfort bowl (400g)",
        category: "dinner" as MealSlot,
        dietaryType: "veg" as DietaryType,
        allergenTags: ["dairy"],
        basePricePaise: 11500,
        packagingFeePaise: 1000,
        photoUrl: "/images/meals/veg-thali.jpg",
      },
    ],
  },
  {
    slug: "spice-hearth-demo",
    ownerEmail: "chef2@demo.local",
    localitySlug: "green-park-demo",
    displayName: "Spice Hearth Home Kitchen",
    description:
      "Small-batch regional thalis and home-baked delicacies prepared fresh (~35 min prep).",
    fssaiNumber: "13326011000892",
    isPureVeg: false,
    commissionBps: 1500,
    latitude: 28.5597,
    longitude: 77.2068,
    deliveryRadiusKm: 5.0,
    dishes: [
      {
        name: "Paneer Bhurji Millet Wraps",
        description:
          "Freshly crumbled cottage cheese tossed with bell peppers rolled in soft jowar-wheat flatbread.",
        portionDescription: "2 artisan wraps + mint dip",
        category: "lunch" as MealSlot,
        dietaryType: "veg" as DietaryType,
        allergenTags: ["dairy", "gluten"],
        basePricePaise: 15500,
        packagingFeePaise: 1000,
        photoUrl: "/images/meals/paneer-lababdar.jpg",
      },
      {
        name: "Masala Omelette & Roasted Pav",
        description: "Fluffy 3-egg herb omelette served alongside butter-toasted ladi pavs.",
        portionDescription: "3-egg omelette + 2 pav",
        category: "lunch" as MealSlot,
        dietaryType: "egg" as DietaryType,
        allergenTags: ["egg", "gluten", "dairy"],
        basePricePaise: 11000,
        packagingFeePaise: 1000,
        photoUrl: "/images/meals/aloo-paratha.jpg",
      },
      {
        name: "Malabar Fish Curry & Red Rice",
        description:
          "Coastal coconut-tamarind fish curry tempered with curry leaves and Matta red rice.",
        portionDescription: "Serves 1 adult (480g)",
        category: "dinner" as MealSlot,
        dietaryType: "non_veg" as DietaryType,
        allergenTags: ["fish"],
        basePricePaise: 23500,
        packagingFeePaise: 2000,
        photoUrl: "/images/meals/kitchen-hero-platter.jpg",
      },
      {
        name: "Palak Chana Masala Bowl",
        description:
          "Velvety spinach and Kabuli chickpea stew spiced gently with home-roasted cumin.",
        portionDescription: "350g curry + 2 multigrain rotis",
        category: "dinner" as MealSlot,
        dietaryType: "veg" as DietaryType,
        allergenTags: ["gluten"],
        basePricePaise: 14500,
        packagingFeePaise: 1000,
        photoUrl: "/images/meals/dal-tadka-roti.jpg",
      },
    ],
  },
] as const;

/**
 * Local demo dish photo URLs served from public/images/meals/. Keyed by dish name.
 * Used by the seed to assign photo_url to menu_items so photo-first cards render immediately in dev.
 */
export const DEMO_DISH_PHOTO_URLS: Readonly<Record<string, string>> = {
  "Poha, Sprouts & Masala Chai Box": "/images/meals/aloo-paratha.jpg",
  "Rajma Chawal Comfort Bowl": "/images/meals/rajma-chawal.jpg",
  "Homestyle Dal Tadka & Phulka Thali": "/images/meals/dal-tadka-roti.jpg",
  "Palak Paneer & Phulka Dinner Thali": "/images/meals/paneer-lababdar.jpg",
  "Jeera Aloo & Moong Khichdi": "/images/meals/veg-thali.jpg",
  "Paneer Bhurji Millet Wraps": "/images/meals/paneer-lababdar.jpg",
  "Masala Omelette & Roasted Pav": "/images/meals/aloo-paratha.jpg",
  "Malabar Fish Curry & Red Rice": "/images/meals/kitchen-hero-platter.jpg",
  "Palak Chana Masala Bowl": "/images/meals/dal-tadka-roti.jpg",
};

export const DEMO_ORDER_KEYS = {
  awaitingUtr: "demo-seed-order-awaiting-utr-001",
  placed: "demo-seed-order-placed-active-002",
  delivered: "demo-seed-order-delivered-hist-003",
} as const;

export interface LocalSupabaseEnv {
  readonly url: string;
  readonly anonKey: string;
  readonly serviceRoleKey: string;
}

export interface SeedDemoSummary {
  readonly supabaseUrl: string;
  readonly users: ReadonlyArray<{
    readonly email: string;
    readonly password: string;
    readonly roles: readonly UserRole[];
    readonly id: string;
  }>;
  readonly localities: ReadonlyArray<{
    readonly slug: string;
    readonly name: string;
    readonly id: string;
  }>;
  readonly kitchens: ReadonlyArray<{
    readonly slug: string;
    readonly displayName: string;
    readonly id: string;
    readonly scheduleCount: number;
  }>;
  readonly orders: {
    readonly awaitingPaymentOrderId: string;
    readonly awaitingPaymentUtr: string;
    readonly placedOrderId: string;
    readonly deliveredOrderId: string;
  };
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const IST_OFFSET_MS = 5.5 * 3600 * 1000;

/**
 * Ensures the target Supabase URL points strictly to a local loopback interface.
 * Refuses execution against staging or production hosts.
 */
export function assertLocalLoopbackUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid NEXT_PUBLIC_SUPABASE_URL: "${rawUrl}"`);
  }

  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `SAFETY ABORT: Demo seed only runs against localhost/127.0.0.1 Supabase (received "${parsed.hostname}").`
    );
  }

  return parsed.toString().replace(/\/+$/, "");
}

function parseEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const result: Record<string, string> = {};
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }

  return result;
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
      const parsed = JSON.parse(output.slice(jsonStart)) as {
        API_URL?: unknown;
        ANON_KEY?: unknown;
        SERVICE_ROLE_KEY?: unknown;
      };
      return {
        ...(typeof parsed.API_URL === "string" ? { url: parsed.API_URL } : {}),
        ...(typeof parsed.ANON_KEY === "string" ? { anonKey: parsed.ANON_KEY } : {}),
        ...(typeof parsed.SERVICE_ROLE_KEY === "string"
          ? { serviceRoleKey: parsed.SERVICE_ROLE_KEY }
          : {}),
      };
    } catch {
      continue;
    }
  }

  return null;
}

export function resolveSeedEnv(override?: Partial<LocalSupabaseEnv>): LocalSupabaseEnv {
  const envFile = parseEnvFile(path.resolve(process.cwd(), ".env.local"));
  let rawUrl =
    override?.url ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? envFile.NEXT_PUBLIC_SUPABASE_URL;
  let anonKey =
    override?.anonKey ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    envFile.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let serviceRoleKey =
    override?.serviceRoleKey ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    envFile.SUPABASE_SERVICE_ROLE_KEY;

  if (rawUrl) {
    // Validate explicit or configured URLs BEFORE attempting CLI fallback or client construction.
    assertLocalLoopbackUrl(rawUrl);
  }

  if (!rawUrl || !anonKey || !serviceRoleKey) {
    const cliStatus = readSupabaseCliStatus();
    rawUrl = rawUrl ?? cliStatus?.url;
    anonKey = anonKey ?? cliStatus?.anonKey;
    serviceRoleKey = serviceRoleKey ?? cliStatus?.serviceRoleKey;
  }

  if (!rawUrl || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Local Supabase credentials unavailable. Start `supabase start` or configure .env.local."
    );
  }

  const safeUrl = assertLocalLoopbackUrl(rawUrl);
  return { url: safeUrl, anonKey, serviceRoleKey };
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

function decodeBase32(base32: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleaned = base32.replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid base32 character in TOTP secret: ${ch}`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(secretBase32: string): string {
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

function computeFutureIstScheduleWindow(
  dayOffset: number,
  slot: MealSlot
): {
  readonly serviceDate: string;
  readonly orderCutoffAt: string;
  readonly deliveryWindowStart: string;
  readonly deliveryWindowEnd: string;
} {
  const nowMs = Date.now();
  const istNow = new Date(nowMs + IST_OFFSET_MS);
  const baseUtcMidnight = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate() + dayOffset,
    0,
    0,
    0,
    0
  );

  const serviceDate = new Date(baseUtcMidnight).toISOString().slice(0, 10);
  const slotHourIst = slot === "breakfast" ? 8 : slot === "lunch" ? 13 : 20;
  // Convert Ist hour back to UTC epoch: IstMidnightUTC - 5.5h + slotHours.
  const deliveryStartMs = baseUtcMidnight - IST_OFFSET_MS + slotHourIst * 3600 * 1000;
  const deliveryEndMs = deliveryStartMs + 90 * 60 * 1000;
  const desiredCutoffMs = nowMs + 18 * 3600 * 1000;
  const orderCutoffMs = Math.min(desiredCutoffMs, deliveryStartMs - 60 * 60 * 1000);

  return {
    serviceDate,
    orderCutoffAt: new Date(orderCutoffMs).toISOString(),
    deliveryWindowStart: new Date(deliveryStartMs).toISOString(),
    deliveryWindowEnd: new Date(deliveryEndMs).toISOString(),
  };
}

async function listAllAuthUsers(svc: TypedClient): Promise<Map<string, User>> {
  const usersByEmail = new Map<string, User>();
  let page = 1;
  const perPage = 1000;

  while (true) {
    const { data, error } = await svc.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Failed listing auth users: ${error.message}`);
    }
    const batch = data.users ?? [];
    for (const user of batch) {
      if (user.email) {
        usersByEmail.set(user.email.toLowerCase(), user);
      }
    }
    if (batch.length < perPage) {
      break;
    }
    page += 1;
  }

  return usersByEmail;
}

async function ensureDemoAccounts(
  svc: TypedClient
): Promise<
  Map<string, { readonly id: string; readonly email: string; readonly roles: readonly UserRole[] }>
> {
  const existingUsers = await listAllAuthUsers(svc);
  const accountMap = new Map<
    string,
    { readonly id: string; readonly email: string; readonly roles: readonly UserRole[] }
  >();

  for (const account of DEMO_ACCOUNTS) {
    const existing = existingUsers.get(account.email.toLowerCase());
    let userId: string;

    if (!existing) {
      const { data: created, error: createErr } = await svc.auth.admin.createUser({
        email: account.email,
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: account.fullName },
      });
      if (createErr || !created.user) {
        throw new Error(
          `Failed creating demo user ${account.email}: ${createErr?.message ?? "unknown"}`
        );
      }
      userId = created.user.id;
    } else {
      const { error: updateErr } = await svc.auth.admin.updateUserById(existing.id, {
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: account.fullName },
      });
      if (updateErr) {
        throw new Error(`Failed updating demo user ${account.email}: ${updateErr.message}`);
      }
      userId = existing.id;
    }

    const { error: profileErr } = await svc.from("profiles").upsert(
      {
        id: userId,
        full_name: account.fullName,
        phone_e164: account.phoneE164,
        is_active: true,
      },
      { onConflict: "id" }
    );
    if (profileErr) {
      throw new Error(`Failed upserting profile for ${account.email}: ${profileErr.message}`);
    }

    const { data: activeRoles, error: rolesReadErr } = await svc
      .from("user_roles")
      .select("role")
      .eq("profile_id", userId)
      .is("revoked_at", null);
    if (rolesReadErr) {
      throw new Error(`Failed reading roles for ${account.email}: ${rolesReadErr.message}`);
    }

    const existingSet = new Set((activeRoles ?? []).map((row) => row.role));
    const missingRoles = account.roles.filter((role) => !existingSet.has(role));

    if (missingRoles.length > 0) {
      const { error: insertRoleErr } = await svc.from("user_roles").insert(
        missingRoles.map((role) => ({
          profile_id: userId,
          role,
        }))
      );
      if (insertRoleErr) {
        throw new Error(`Failed assigning roles for ${account.email}: ${insertRoleErr.message}`);
      }
    }

    accountMap.set(account.email, {
      id: userId,
      email: account.email,
      roles: account.roles,
    });
  }

  return accountMap;
}

async function ensureLocalitiesAndRuntimeConfigs(
  svc: TypedClient,
  adminUserId: string
): Promise<Map<string, string>> {
  const localityIdsBySlug = new Map<string, string>();

  for (const loc of DEMO_LOCALITIES) {
    const { data, error } = await svc
      .from("localities")
      .upsert(
        {
          slug: loc.slug,
          name: loc.name,
          city: loc.city,
          state_name: loc.stateName,
          pincodes: [...loc.pincodes],
          is_active: true,
        },
        { onConflict: "slug" }
      )
      .select("id, slug")
      .single();

    if (error || !data) {
      throw new Error(`Failed upserting locality ${loc.slug}: ${error?.message ?? "unknown"}`);
    }
    localityIdsBySlug.set(data.slug, data.id);
  }

  const demoConfigs: ReadonlyArray<{
    readonly key: string;
    readonly value: string | number;
    readonly is_public: boolean;
  }> = [
    { key: "deliveryFeePaise", value: 3000, is_public: true },
    { key: "freeDeliveryThresholdPaise", value: 29900, is_public: true },
    { key: "foodTaxBps", value: 0, is_public: false },
    { key: "deliveryTaxBps", value: 0, is_public: false },
    { key: "upi.merchantVpa", value: "demo-merchant@upi", is_public: true },
    { key: "upi.payeeName", value: "Homemade Marketplace Demo Escrow", is_public: true },
  ];

  const { error: configErr } = await svc.from("runtime_configs").upsert(
    demoConfigs.map((entry) => ({
      key: entry.key,
      value: entry.value,
      is_public: entry.is_public,
      updated_by: adminUserId,
    })),
    { onConflict: "key" }
  );

  if (configErr) {
    throw new Error(`Failed upserting demo runtime_configs: ${configErr.message}`);
  }

  return localityIdsBySlug;
}

async function ensureCustomerAddresses(
  svc: TypedClient,
  customerId: string,
  primaryLocalityId: string
): Promise<string> {
  const demoAddresses = [
    {
      label: "Home",
      recipient_name: "Aarav Customer",
      recipient_phone: "+919876543210",
      line1: "Flat 3B, Sunrise Apartments",
      line2: "Block C, Central Sector",
      landmark: "Near Central Metro Gate 2",
      pincode: "110011",
      latitude: 28.6185,
      longitude: 77.2135,
      is_default: true,
    },
    {
      label: "Work",
      recipient_name: "Aarav Customer",
      recipient_phone: "+919876543210",
      line1: "2nd Floor, Civic Tech Hub",
      line2: "Lane 4, Commercial Enclave",
      landmark: "Opposite Community Park",
      pincode: "110012",
      latitude: 28.6289,
      longitude: 77.2195,
      is_default: false,
    },
  ] as const;

  const { data: existing, error: readErr } = await svc
    .from("addresses")
    .select("id, label, is_default")
    .eq("profile_id", customerId);

  if (readErr) {
    throw new Error(`Failed loading customer demo addresses: ${readErr.message}`);
  }

  let primaryAddressId = "";
  const hasExistingDefault = (existing ?? []).some((row) => row.is_default);

  for (const addr of demoAddresses) {
    const match = (existing ?? []).find((row) => row.label === addr.label);
    if (match) {
      const { error: updateErr } = await svc
        .from("addresses")
        .update({
          locality_id: primaryLocalityId,
          recipient_name: addr.recipient_name,
          recipient_phone: addr.recipient_phone,
          line1: addr.line1,
          line2: addr.line2,
          landmark: addr.landmark,
          pincode: addr.pincode,
          latitude: addr.latitude,
          longitude: addr.longitude,
        })
        .eq("id", match.id);
      if (updateErr) {
        throw new Error(`Failed updating demo address ${addr.label}: ${updateErr.message}`);
      }
      if (addr.is_default) primaryAddressId = match.id;
    } else {
      const { data: inserted, error: insertErr } = await svc
        .from("addresses")
        .insert({
          profile_id: customerId,
          locality_id: primaryLocalityId,
          label: addr.label,
          recipient_name: addr.recipient_name,
          recipient_phone: addr.recipient_phone,
          line1: addr.line1,
          line2: addr.line2,
          landmark: addr.landmark,
          pincode: addr.pincode,
          latitude: addr.latitude,
          longitude: addr.longitude,
          is_default: addr.is_default && !hasExistingDefault,
        })
        .select("id")
        .single();
      if (insertErr || !inserted) {
        throw new Error(
          `Failed inserting demo address ${addr.label}: ${insertErr?.message ?? "unknown"}`
        );
      }
      if (addr.is_default) primaryAddressId = inserted.id;
    }
  }

  return primaryAddressId;
}

async function ensureKitchensMenusAndSchedules(
  svc: TypedClient,
  accountMap: Map<
    string,
    { readonly id: string; readonly email: string; readonly roles: readonly UserRole[] }
  >,
  localityIdsBySlug: Map<string, string>,
  adminUserId: string
): Promise<{
  readonly kitchens: Array<{
    readonly slug: string;
    readonly displayName: string;
    readonly id: string;
    readonly scheduleCount: number;
  }>;
  readonly primaryKitchenId: string;
  readonly primaryLunchScheduleId: string;
  readonly primaryLunchItems: Array<{ readonly scheduleItemId: string; readonly name: string }>;
}> {
  const seededKitchens: Array<{
    readonly slug: string;
    readonly displayName: string;
    readonly id: string;
    readonly scheduleCount: number;
  }> = [];

  let primaryKitchenId = "";
  let primaryLunchScheduleId = "";
  const primaryLunchItems: Array<{ readonly scheduleItemId: string; readonly name: string }> = [];

  for (const spec of DEMO_KITCHENS) {
    const owner = accountMap.get(spec.ownerEmail);
    const localityId = localityIdsBySlug.get(spec.localitySlug);
    if (!owner || !localityId) {
      throw new Error(`Missing owner or locality reference for kitchen ${spec.slug}`);
    }

    const { data: kitchen, error: kitchenErr } = await svc
      .from("kitchens")
      .upsert(
        {
          owner_profile_id: owner.id,
          locality_id: localityId,
          slug: spec.slug,
          display_name: spec.displayName,
          description: spec.description,
          fssai_number: spec.fssaiNumber,
          is_pure_veg: spec.isPureVeg,
          status: "approved",
          is_accepting_orders: true,
          commission_bps: spec.commissionBps,
          latitude: spec.latitude,
          longitude: spec.longitude,
          delivery_radius_km: spec.deliveryRadiusKm,
          approved_by: adminUserId,
          approved_at: new Date().toISOString(),
        },
        { onConflict: "slug" }
      )
      .select("id, slug, display_name")
      .single();

    if (kitchenErr || !kitchen) {
      throw new Error(`Failed upserting kitchen ${spec.slug}: ${kitchenErr?.message ?? "unknown"}`);
    }

    // Load existing dishes to avoid duplicates on re-runs.
    const { data: existingDishes, error: dishReadErr } = await svc
      .from("menu_items")
      .select("id, name")
      .eq("kitchen_id", kitchen.id);
    if (dishReadErr) {
      throw new Error(`Failed reading dishes for ${spec.slug}: ${dishReadErr.message}`);
    }

    const dishIdsByCategory: Record<
      MealSlot,
      Array<{ readonly id: string; readonly name: string }>
    > = {
      breakfast: [],
      lunch: [],
      snacks: [],
      dinner: [],
    };

    for (const dish of spec.dishes) {
      const existingDish = (existingDishes ?? []).find((d) => d.name === dish.name);
      let dishId: string;

      if (existingDish) {
        const { error: updDishErr } = await svc
          .from("menu_items")
          .update({
            description: dish.description,
            portion_description: dish.portionDescription,
            category: dish.category,
            dietary_type: dish.dietaryType,
            allergen_tags: [...dish.allergenTags],
            base_price_paise: dish.basePricePaise,
            packaging_fee_paise: dish.packagingFeePaise,
            is_active: true,
            photo_url: DEMO_DISH_PHOTO_URLS[dish.name] ?? null,
          })
          .eq("id", existingDish.id);
        if (updDishErr) {
          throw new Error(`Failed updating dish ${dish.name}: ${updDishErr.message}`);
        }
        dishId = existingDish.id;
      } else {
        const { data: insertedDish, error: insDishErr } = await svc
          .from("menu_items")
          .insert({
            kitchen_id: kitchen.id,
            name: dish.name,
            description: dish.description,
            portion_description: dish.portionDescription,
            category: dish.category,
            dietary_type: dish.dietaryType,
            allergen_tags: [...dish.allergenTags],
            base_price_paise: dish.basePricePaise,
            packaging_fee_paise: dish.packagingFeePaise,
            is_active: true,
            photo_url: DEMO_DISH_PHOTO_URLS[dish.name] ?? null,
          })
          .select("id")
          .single();
        if (insDishErr || !insertedDish) {
          throw new Error(
            `Failed inserting dish ${dish.name}: ${insDishErr?.message ?? "unknown"}`
          );
        }
        dishId = insertedDish.id;
      }

      dishIdsByCategory[dish.category].push({ id: dishId, name: dish.name });
    }

    let scheduleCount = 0;
    for (const dayOffset of [1, 2]) {
      for (const slot of ["breakfast", "lunch", "dinner"] as const) {
        const slotDishes = dishIdsByCategory[slot];
        if (slotDishes.length === 0) continue;

        const window = computeFutureIstScheduleWindow(dayOffset, slot);
        const { data: schedule, error: schedErr } = await svc
          .from("menu_schedules")
          .upsert(
            {
              kitchen_id: kitchen.id,
              service_date: window.serviceDate,
              meal_slot: slot,
              order_cutoff_at: window.orderCutoffAt,
              delivery_window_start: window.deliveryWindowStart,
              delivery_window_end: window.deliveryWindowEnd,
              status: "published",
            },
            { onConflict: "kitchen_id,service_date,meal_slot" }
          )
          .select("id")
          .single();

        if (schedErr || !schedule) {
          throw new Error(
            `Failed upserting schedule ${spec.slug} ${window.serviceDate} ${slot}: ${schedErr?.message ?? "unknown"}`
          );
        }
        scheduleCount += 1;

        for (const item of slotDishes) {
          const { data: schedItem, error: siErr } = await svc
            .from("menu_schedule_items")
            .upsert(
              {
                schedule_id: schedule.id,
                menu_item_id: item.id,
                total_portions: 20,
                max_per_order: 4,
              },
              { onConflict: "schedule_id,menu_item_id" }
            )
            .select("id")
            .single();

          if (siErr || !schedItem) {
            throw new Error(`Failed upserting schedule item: ${siErr?.message ?? "unknown"}`);
          }

          if (spec.slug === "tiffin-ghar-demo" && dayOffset === 1 && slot === "lunch") {
            primaryKitchenId = kitchen.id;
            primaryLunchScheduleId = schedule.id;
            primaryLunchItems.push({ scheduleItemId: schedItem.id, name: item.name });
          }
        }
      }
    }

    seededKitchens.push({
      slug: kitchen.slug,
      displayName: kitchen.display_name,
      id: kitchen.id,
      scheduleCount,
    });
  }

  return {
    kitchens: seededKitchens,
    primaryKitchenId,
    primaryLunchScheduleId,
    primaryLunchItems,
  };
}

async function ensureSampleOrders(
  svc: TypedClient,
  env: LocalSupabaseEnv,
  params: {
    readonly customerAddressId: string;
    readonly primaryKitchenId: string;
    readonly primaryLunchScheduleId: string;
    readonly primaryLunchItems: readonly {
      readonly scheduleItemId: string;
      readonly name: string;
    }[];
  }
): Promise<SeedDemoSummary["orders"]> {
  const { data: existingOrders, error: existingErr } = await svc
    .from("orders")
    .select("id, idempotency_key")
    .in("idempotency_key", [
      DEMO_ORDER_KEYS.awaitingUtr,
      DEMO_ORDER_KEYS.placed,
      DEMO_ORDER_KEYS.delivered,
    ]);

  if (existingErr) {
    throw new Error(`Failed checking existing demo orders: ${existingErr.message}`);
  }

  const orderByKey = new Map<string, string>(
    (existingOrders ?? []).map((row) => [row.idempotency_key, row.id])
  );

  const awaitingExistingId = orderByKey.get(DEMO_ORDER_KEYS.awaitingUtr);
  const placedExistingId = orderByKey.get(DEMO_ORDER_KEYS.placed);
  const deliveredExistingId = orderByKey.get(DEMO_ORDER_KEYS.delivered);

  const firstItem = params.primaryLunchItems[0];
  const secondItem = params.primaryLunchItems[1] ?? firstItem;
  if (!firstItem || !secondItem) {
    throw new Error("Missing scheduled lunch items for sample demo orders.");
  }

  let awaitingPaymentOrderId = awaitingExistingId ?? "";
  let placedOrderId = placedExistingId ?? "";
  let deliveredOrderId = deliveredExistingId ?? "";

  if (!awaitingPaymentOrderId || !placedOrderId || !deliveredOrderId) {
    const custClient = createScopedClient(env.url, env.anonKey);
    const { error: custSignInErr } = await custClient.auth.signInWithPassword({
      email: "customer@demo.local",
      password: DEMO_PASSWORD,
    });
    if (custSignInErr) {
      throw new Error(`Failed signing in demo customer: ${custSignInErr.message}`);
    }

    // 1) Awaiting payment + submitted 12-digit UTR (123456789012) for /admin/payments verification.
    if (!awaitingPaymentOrderId) {
      const res1 = await custClient.rpc("rpc_reserve_and_create_order", {
        p_kitchen_id: params.primaryKitchenId,
        p_schedule_id: params.primaryLunchScheduleId,
        p_address_id: params.customerAddressId,
        p_items: [{ menu_schedule_item_id: firstItem.scheduleItemId, quantity: 2 }],
        p_idempotency_key: DEMO_ORDER_KEYS.awaitingUtr,
      });
      if (res1.error) {
        throw new Error(`Failed creating demo order 1: ${res1.error.message}`);
      }
      const created1 = res1.data as { readonly order_id: string; readonly payment_id: string };
      awaitingPaymentOrderId = created1.order_id;

      const utrRes1 = await custClient.rpc("rpc_submit_manual_upi_utr", {
        p_payment_id: created1.payment_id,
        p_utr: "123456789012",
      });
      if (utrRes1.error) {
        throw new Error(`Failed submitting demo UTR 123456789012: ${utrRes1.error.message}`);
      }
    }

    // Create temporary aal2 admin session ONLY when verified demo orders need creation,
    // then unenroll the temporary factor so admin@demo.local still gets first-run QR setup in browser.
    if (!placedOrderId || !deliveredOrderId) {
      const adminClient = createScopedClient(env.url, env.anonKey);
      const { error: adminSignInErr } = await adminClient.auth.signInWithPassword({
        email: "admin@demo.local",
        password: DEMO_PASSWORD,
      });
      if (adminSignInErr) {
        throw new Error(`Failed signing in demo admin: ${adminSignInErr.message}`);
      }

      const { data: enrolled, error: enrollErr } = await adminClient.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `temp-demo-seed-${Date.now()}`,
      });
      if (enrollErr || !enrolled || enrolled.type !== "totp") {
        throw new Error(
          `Failed enrolling temporary admin TOTP: ${enrollErr?.message ?? "unknown"}`
        );
      }

      try {
        const { error: challengeErr } = await adminClient.auth.mfa.challengeAndVerify({
          factorId: enrolled.id,
          code: generateTotpCode(enrolled.totp.secret),
        });
        if (challengeErr) {
          throw new Error(`Failed verifying temporary admin TOTP: ${challengeErr.message}`);
        }

        // 2) Placed order (verified) ready for Chef acceptance/prep at /chef/orders.
        if (!placedOrderId) {
          const res2 = await custClient.rpc("rpc_reserve_and_create_order", {
            p_kitchen_id: params.primaryKitchenId,
            p_schedule_id: params.primaryLunchScheduleId,
            p_address_id: params.customerAddressId,
            p_items: [
              { menu_schedule_item_id: firstItem.scheduleItemId, quantity: 1 },
              ...(secondItem.scheduleItemId !== firstItem.scheduleItemId
                ? [{ menu_schedule_item_id: secondItem.scheduleItemId, quantity: 1 }]
                : []),
            ],
            p_idempotency_key: DEMO_ORDER_KEYS.placed,
          });
          if (res2.error) {
            throw new Error(`Failed creating demo order 2: ${res2.error.message}`);
          }
          const created2 = res2.data as { readonly order_id: string; readonly payment_id: string };
          placedOrderId = created2.order_id;

          const utrRes2 = await custClient.rpc("rpc_submit_manual_upi_utr", {
            p_payment_id: created2.payment_id,
            p_utr: "123456789013",
          });
          if (utrRes2.error) {
            throw new Error(`Failed submitting demo UTR 2: ${utrRes2.error.message}`);
          }

          const ver2 = await adminClient.rpc("rpc_verify_manual_upi_payment", {
            p_payment_id: created2.payment_id,
            p_decision: "verified",
            p_note: "Demo seed verified UPI settlement entry",
          });
          if (ver2.error) {
            throw new Error(`Failed verifying demo order 2: ${ver2.error.message}`);
          }
        }

        // 3) Delivered historical order for OrderTimeline & RefundRequestModal verification.
        if (!deliveredOrderId) {
          const res3 = await custClient.rpc("rpc_reserve_and_create_order", {
            p_kitchen_id: params.primaryKitchenId,
            p_schedule_id: params.primaryLunchScheduleId,
            p_address_id: params.customerAddressId,
            p_items: [{ menu_schedule_item_id: secondItem.scheduleItemId, quantity: 2 }],
            p_idempotency_key: DEMO_ORDER_KEYS.delivered,
          });
          if (res3.error) {
            throw new Error(`Failed creating demo order 3: ${res3.error.message}`);
          }
          const created3 = res3.data as { readonly order_id: string; readonly payment_id: string };
          deliveredOrderId = created3.order_id;

          const utrRes3 = await custClient.rpc("rpc_submit_manual_upi_utr", {
            p_payment_id: created3.payment_id,
            p_utr: "123456789014",
          });
          if (utrRes3.error) {
            throw new Error(`Failed submitting demo UTR 3: ${utrRes3.error.message}`);
          }

          const ver3 = await adminClient.rpc("rpc_verify_manual_upi_payment", {
            p_payment_id: created3.payment_id,
            p_decision: "verified",
            p_note: "Demo seed verified delivered order payment",
          });
          if (ver3.error) {
            throw new Error(`Failed verifying demo order 3: ${ver3.error.message}`);
          }

          const chefClient = createScopedClient(env.url, env.anonKey);
          const { error: chefSignInErr } = await chefClient.auth.signInWithPassword({
            email: "chef@demo.local",
            password: DEMO_PASSWORD,
          });
          if (chefSignInErr) {
            throw new Error(`Failed signing in demo chef: ${chefSignInErr.message}`);
          }

          for (const nextStatus of [
            "accepted",
            "preparing",
            "ready_for_pickup",
            "delivered",
          ] as const) {
            const trRes = await chefClient.rpc("rpc_transition_order_status", {
              p_order_id: deliveredOrderId,
              p_to_status: nextStatus,
              p_reason: `Demo seed progression to ${nextStatus}`,
            });
            if (trRes.error) {
              throw new Error(
                `Failed advancing demo order 3 to ${nextStatus}: ${trRes.error.message}`
              );
            }
          }
        }
      } finally {
        await adminClient.auth.mfa.unenroll({ factorId: enrolled.id });
      }
    }
  }

  return {
    awaitingPaymentOrderId,
    awaitingPaymentUtr: "123456789012",
    placedOrderId,
    deliveredOrderId,
  };
}

/**
 * Repeatable idempotent local development seeder populating test accounts, localities,
 * kitchens, future IST meal schedules, runtime configs, and sample transactional orders.
 */
export async function seedDevDemo(
  envOverride?: Partial<LocalSupabaseEnv>
): Promise<SeedDemoSummary> {
  const env = resolveSeedEnv(envOverride);
  const svc = createScopedClient(env.url, env.serviceRoleKey);

  const accountMap = await ensureDemoAccounts(svc);
  const customerAccount = accountMap.get("customer@demo.local");
  const adminAccount = accountMap.get("admin@demo.local");
  if (!customerAccount || !adminAccount) {
    throw new Error("Core demo accounts failed to initialise.");
  }

  const localityIdsBySlug = await ensureLocalitiesAndRuntimeConfigs(svc, adminAccount.id);
  const primaryLocalityId = localityIdsBySlug.get("central-sector-demo");
  if (!primaryLocalityId) {
    throw new Error("Primary demo locality failed to initialise.");
  }

  const customerAddressId = await ensureCustomerAddresses(
    svc,
    customerAccount.id,
    primaryLocalityId
  );

  const { kitchens, primaryKitchenId, primaryLunchScheduleId, primaryLunchItems } =
    await ensureKitchensMenusAndSchedules(svc, accountMap, localityIdsBySlug, adminAccount.id);

  const orders = await ensureSampleOrders(svc, env, {
    customerAddressId,
    primaryKitchenId,
    primaryLunchScheduleId,
    primaryLunchItems,
  });

  await ensureSampleSubscriptions(svc, {
    customerId: customerAccount.id,
    adminId: adminAccount.id,
    primaryKitchenId,
    customerAddressId,
  });

  await ensureSamplePartnerAndPrepFixtures(svc, {
    customerId: customerAccount.id,
    adminId: adminAccount.id,
    primaryLocalityId,
    primaryKitchenId,
    customerAddressId,
  });

  return {
    supabaseUrl: env.url,
    users: DEMO_ACCOUNTS.map((acct) => {
      const entry = accountMap.get(acct.email);
      return {
        email: acct.email,
        password: DEMO_PASSWORD,
        roles: acct.roles,
        id: entry?.id ?? "",
      };
    }),
    localities: DEMO_LOCALITIES.map((loc) => ({
      slug: loc.slug,
      name: loc.name,
      id: localityIdsBySlug.get(loc.slug) ?? "",
    })),
    kitchens,
    orders,
  };
}

function formatCliSummary(summary: SeedDemoSummary): string {
  const lines: string[] = [
    "",
    "==============================================================================",
    " LOCAL DEVELOPMENT DEMO SEED COMPLETE",
    "==============================================================================",
    `Supabase API: ${summary.supabaseUrl}`,
    "",
    "Demo Accounts (Password for all: Password123!):",
    ...summary.users.map(
      (u) => `  - ${u.email.padEnd(22)} roles=[${u.roles.join(", ")}]  id=${u.id}`
    ),
    "  * Note: On first browser login at /auth/mfa, admin@demo.local scans the",
    "          TOTP QR code once to enrol MFA and upgrade the session to aal2.",
    "",
    "Active Localities:",
    ...summary.localities.map((l) => `  - ${l.name} (${l.slug})`),
    "",
    "Verified Kitchens & Published Future IST Schedules:",
    ...summary.kitchens.map(
      (k) => `  - ${k.displayName} (${k.slug}) -> ${String(k.scheduleCount)} published schedules`
    ),
    "",
    "Sample Transactional Orders:",
    `  - Awaiting Payment (UTR ${summary.orders.awaitingPaymentUtr}): ${summary.orders.awaitingPaymentOrderId}`,
    `  - Placed (Verified, ready for Chef):   ${summary.orders.placedOrderId}`,
    `  - Delivered (Timeline / Refunds):      ${summary.orders.deliveredOrderId}`,
    "",
    "Ready-to-Test Local URLs:",
    "  - Public Discovery: http://localhost:3000/kitchens",
    "  - Login / MFA:      http://localhost:3000/auth/login",
    "  - Customer Orders:  http://localhost:3000/orders",
    "  - Chef Portal:      http://localhost:3000/chef",
    "  - Admin Queue:      http://localhost:3000/admin",
    "==============================================================================",
    "",
  ];
  return lines.join("\n");
}

async function runCli(): Promise<void> {
  try {
    const summary = await seedDevDemo();
    process.stdout.write(formatCliSummary(summary));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Demo seed failed: ${message}`);
    process.exitCode = 1;
  }
}

const executedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const currentPath = fileURLToPath(import.meta.url);
if (executedPath === currentPath) {
  void runCli();
}
