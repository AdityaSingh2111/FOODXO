// src/server/actions/admin-config.actions.ts
// Validated Next.js Server Action for aal2 admin runtime configuration updates.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { updateRuntimeConfig } from "@/server/domains/operations/operations.service";

import type { AppResult } from "@/lib/errors/app-error";
import type { Tables } from "@/server/data/database.types";

/**
 * Updates a centrally governed `runtime_configs` entry as an `aal2`-verified admin.
 */
export async function updateRuntimeConfigAction(
  input: unknown
): Promise<AppResult<Tables<"runtime_configs">>> {
  return runServerAction(async () => {
    const updated = await updateRuntimeConfig(input);
    revalidatePath(routes.admin.configs);
    revalidatePath(routes.public.home);
    return updated;
  });
}
