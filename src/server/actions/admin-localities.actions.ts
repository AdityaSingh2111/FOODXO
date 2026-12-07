// src/server/actions/admin-localities.actions.ts
// Validated Next.js Server Actions for aal2 admin service locality creation, updates, and activation.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { revalidateSeoSurface } from "@/server/cache/seo-revalidation";
import {
  createAdminLocality,
  toggleAdminLocalityActive,
  updateAdminLocality,
} from "@/server/domains/localities/localities.service";

import type { AppResult } from "@/lib/errors/app-error";
import type { AdminLocalityView } from "@/lib/validation";
import type { Tables } from "@/server/data/database.types";

function toAdminLocalityView(row: Tables<"localities">): AdminLocalityView {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    city: row.city,
    stateName: row.state_name,
    pincodes: row.pincodes,
    isActive: row.is_active,
    updatedAt: row.updated_at,
  };
}

function revalidateLocalityPaths(row: Tables<"localities">): void {
  revalidateSeoSurface({
    locality: { city: row.city, slug: row.slug },
    localityScope: true,
  });
  revalidatePath(routes.admin.localities);
  revalidatePath(routes.admin.dashboard);
  revalidatePath(routes.public.partnerApply);
  revalidatePath(routes.customer.addresses);
  revalidatePath(routes.customer.checkout);
}

/**
 * Creates a new service locality as an `aal2`-verified admin.
 */
export async function createLocalityAction(input: unknown): Promise<AppResult<AdminLocalityView>> {
  return runServerAction(async () => {
    const created = await createAdminLocality(input);
    revalidateLocalityPaths(created);
    return toAdminLocalityView(created);
  });
}

/**
 * Updates an existing service locality's metadata, PIN codes, or active status as an `aal2`-verified admin.
 */
export async function updateLocalityAction(input: unknown): Promise<AppResult<AdminLocalityView>> {
  return runServerAction(async () => {
    const updated = await updateAdminLocality(input);
    revalidateLocalityPaths(updated);
    return toAdminLocalityView(updated);
  });
}

/**
 * Activates or deactivates an existing service locality as an `aal2`-verified admin.
 */
export async function toggleLocalityActiveAction(
  input: unknown
): Promise<AppResult<AdminLocalityView>> {
  return runServerAction(async () => {
    const updated = await toggleAdminLocalityActive(input);
    revalidateLocalityPaths(updated);
    return toAdminLocalityView(updated);
  });
}
