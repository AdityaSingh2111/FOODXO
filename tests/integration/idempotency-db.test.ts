// tests/integration/idempotency-db.test.ts
// Live PostgreSQL 00013 idempotency RPC & RLS integration checks (runs when local Supabase is up).

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createIdempotencyKey } from "@/lib/utils/idempotency";
import { withServerIdempotency } from "@/server/data/repositories";

import {
  createScopedClient,
  resolveReachableSupabase,
  signInWithRetry,
} from "./helpers/supabase-rpc-helpers";

const localSupabase = await resolveReachableSupabase();

describe.skipIf(!localSupabase)("PostgreSQL 00013 Idempotency RPCs (live local Supabase)", () => {
  it("persists idempotency_records and blocks cross-user replay", async () => {
    if (!localSupabase) return;
    const customerA = createScopedClient(localSupabase.url, localSupabase.anonKey);
    const customerB = createScopedClient(localSupabase.url, localSupabase.anonKey);
    await signInWithRetry(customerA, "customer1@demo.local", "Demo@12345");
    await signInWithRetry(customerB, "chef1@demo.local", "Demo@12345");
    const [{ data: uA }, { data: uB }] = await Promise.all([
      customerA.auth.getUser(),
      customerB.auth.getUser(),
    ]);

    const key = createIdempotencyKey();
    let count = 0;

    const first = await withServerIdempotency(
      key,
      uA.user?.id ?? "11111111-1111-4111-8111-111111111111",
      () => Promise.resolve({ count: (count += 1) }),
      { client: customerA, operation: "test.live_pg_idem" }
    );
    const replay = await withServerIdempotency(
      key,
      uA.user?.id ?? "11111111-1111-4111-8111-111111111111",
      () => Promise.resolve({ count: (count += 1) }),
      { client: customerA, operation: "test.live_pg_idem" }
    );

    expect(count).toBe(1);
    expect(replay).toEqual(first);
    await expect(
      withServerIdempotency(
        key,
        uB.user?.id ?? "22222222-2222-4222-8222-222222222222",
        () => Promise.resolve({ count: 99 }),
        { client: customerB, operation: "test.live_pg_idem" }
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
