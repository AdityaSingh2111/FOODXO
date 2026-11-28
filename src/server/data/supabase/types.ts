// src/server/data/supabase/types.ts
// Shared server-only TypedSupabaseClient contract parameterized with generated PostgreSQL types.
import "server-only";

import type { Database } from "@/server/data/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Strictly typed Supabase client supporting both SSR request clients and test/service clients. */
export type TypedSupabaseClient = SupabaseClient<Database>;
