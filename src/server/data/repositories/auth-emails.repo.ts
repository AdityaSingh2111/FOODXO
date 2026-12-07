// src/server/data/repositories/auth-emails.repo.ts
// Shared server-only helper resolving Supabase Auth emails in batches instead of N+1 admin lookups.
import "server-only";

import { createServiceRoleClient } from "@/server/data/supabase/service";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const SMALL_LOOKUP_THRESHOLD = 5;
const LIST_USERS_PAGE_SIZE = 200;
const MAX_LIST_USERS_PAGES = 5;

/**
 * Resolves verified Supabase Auth emails for a set of user IDs while avoiding unbounded N+1
 * `auth.admin.getUserById` waterfalls on admin review queues. Degrades gracefully to an empty map
 * when service-role credentials are unavailable in unit-test environments.
 */
export async function lookupAuthUserEmailsByIdsRepo(
  userIds: readonly string[],
  serviceClient?: TypedSupabaseClient
): Promise<Map<string, string>> {
  const uniqueIds = [...new Set(userIds.filter((id) => id.trim().length > 0))];
  const emailsById = new Map<string, string>();
  if (uniqueIds.length === 0) {
    return emailsById;
  }

  let svc: TypedSupabaseClient;
  try {
    svc = serviceClient ?? createServiceRoleClient();
  } catch {
    return emailsById;
  }

  const remaining = new Set(uniqueIds);

  try {
    // Use bounded pagination when queue size exceeds SMALL_LOOKUP_THRESHOLD to cut Auth API calls.
    if (
      uniqueIds.length > SMALL_LOOKUP_THRESHOLD &&
      typeof svc.auth?.admin?.listUsers === "function"
    ) {
      for (let page = 1; page <= MAX_LIST_USERS_PAGES && remaining.size > 0; page += 1) {
        const { data, error } = await svc.auth.admin.listUsers({
          page,
          perPage: LIST_USERS_PAGE_SIZE,
        });
        if (error || !data?.users) break;
        for (const user of data.users) {
          if (remaining.has(user.id)) {
            if (user.email) {
              emailsById.set(user.id, user.email);
            }
            remaining.delete(user.id);
          }
        }
        if (data.users.length < LIST_USERS_PAGE_SIZE) break;
      }
    }

    if (remaining.size > 0 && typeof svc.auth?.admin?.getUserById === "function") {
      const targetIds = [...remaining];
      const results = await Promise.all(
        targetIds.map(async (uid) => {
          const { data } = await svc.auth.admin.getUserById(uid);
          return { uid, email: data?.user?.email ?? null };
        })
      );
      for (const entry of results) {
        if (entry.email) {
          emailsById.set(entry.uid, entry.email);
        }
      }
    }
  } catch {
    // Service-role auth lookup degrades gracefully when offline or partially mocked.
  }

  return emailsById;
}
