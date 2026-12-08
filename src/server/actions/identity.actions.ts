// src/server/actions/identity.actions.ts
// Validated Next.js Server Actions for customer profile and delivery address management.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import {
  createCurrentUserAddress,
  deleteCurrentUserAddress,
  updateCurrentUserAddress,
  updateCurrentUserProfile,
} from "@/server/domains/identity/identity.service";

import type { AppResult } from "@/lib/errors/app-error";
import type { Tables } from "@/server/data/database.types";

/**
 * Updates the authenticated user's profile fields and revalidates account views.
 */
export async function updateProfileAction(input: unknown): Promise<AppResult<Tables<"profiles">>> {
  return runServerAction(async () => {
    const updated = await updateCurrentUserProfile(input);
    revalidatePath(routes.customer.settings);
    revalidatePath("/", "layout");
    return updated;
  });
}

/**
 * Creates a saved delivery address owned by the authenticated caller.
 */
export async function createAddressAction(input: unknown): Promise<AppResult<Tables<"addresses">>> {
  return runServerAction(async () => {
    const created = await createCurrentUserAddress(input);
    revalidatePath(routes.customer.addresses);
    revalidatePath(routes.customer.checkout);
    return created;
  });
}

/**
 * Updates an owned delivery address and revalidates checkout/address views.
 */
export async function updateAddressAction(
  addressId: string,
  input: unknown
): Promise<AppResult<Tables<"addresses">>> {
  return runServerAction(async () => {
    const updated = await updateCurrentUserAddress(addressId, input);
    revalidatePath(routes.customer.addresses);
    revalidatePath(routes.customer.checkout);
    return updated;
  });
}

/**
 * Deletes an owned delivery address by UUID and revalidates checkout/address views.
 */
export async function deleteAddressAction(addressId: string): Promise<AppResult<string>> {
  return runServerAction(async () => {
    const deletedId = await deleteCurrentUserAddress(addressId);
    revalidatePath(routes.customer.addresses);
    revalidatePath(routes.customer.checkout);
    return deletedId;
  });
}
