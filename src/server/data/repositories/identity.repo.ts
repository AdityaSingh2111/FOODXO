// src/server/data/repositories/identity.repo.ts
// Thin typed repository for user profiles and customer delivery addresses.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type AddressRow = Omit<Tables<"addresses">, "location">;

const ADDRESS_LIST_COLUMNS =
  "id, profile_id, locality_id, label, recipient_name, recipient_phone, line1, line2, landmark, pincode, latitude, longitude, is_default, created_at, updated_at";

export interface UpdateOwnProfileInput {
  readonly fullName: string;
  readonly phoneE164?: string | null | undefined;
}

export interface CreateAddressInput {
  readonly localityId: string;
  readonly label: string;
  readonly recipientName: string;
  readonly recipientPhone: string;
  readonly line1: string;
  readonly line2?: string | null | undefined;
  readonly landmark: string;
  readonly pincode: string;
  readonly isDefault?: boolean | undefined;
}

export interface UpdateAddressInput {
  readonly localityId?: string | undefined;
  readonly label?: string | undefined;
  readonly recipientName?: string | undefined;
  readonly recipientPhone?: string | undefined;
  readonly line1?: string | undefined;
  readonly line2?: string | null | undefined;
  readonly landmark?: string | undefined;
  readonly pincode?: string | undefined;
  readonly isDefault?: boolean | undefined;
}

/**
 * Fetches a single profile by user ID, returning `null` if missing or inaccessible.
 */
export async function getProfileById(
  client: TypedSupabaseClient,
  userId: string
): Promise<Tables<"profiles"> | null> {
  const { data, error } = await client.from("profiles").select("*").eq("id", userId).maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch user profile.");
  }

  return data;
}

/**
 * Updates the caller's profile display name and optional operational `+91` phone number.
 */
export async function updateOwnProfile(
  client: TypedSupabaseClient,
  userId: string,
  input: UpdateOwnProfileInput
): Promise<Tables<"profiles">> {
  const { data, error } = await client
    .from("profiles")
    .update({
      full_name: input.fullName,
      ...(input.phoneE164 !== undefined ? { phone_e164: input.phoneE164 } : {}),
    })
    .eq("id", userId)
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to update profile.");
  }

  return data;
}

/**
 * Lists saved delivery addresses for `profileId`, default address first.
 */
export async function listAddresses(
  client: TypedSupabaseClient,
  profileId: string
): Promise<AddressRow[]> {
  const { data, error } = await client
    .from("addresses")
    .select(ADDRESS_LIST_COLUMNS)
    .eq("profile_id", profileId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    throw mapPostgresError(error, "Unable to list saved delivery addresses.");
  }

  return data ?? [];
}

/**
 * Creates a new delivery address belonging to `profileId`.
 */
export async function createAddress(
  client: TypedSupabaseClient,
  profileId: string,
  input: CreateAddressInput
): Promise<Tables<"addresses">> {
  const { data, error } = await client
    .from("addresses")
    .insert({
      profile_id: profileId,
      locality_id: input.localityId,
      label: input.label,
      recipient_name: input.recipientName,
      recipient_phone: input.recipientPhone,
      line1: input.line1,
      landmark: input.landmark,
      pincode: input.pincode,
      ...(input.line2 !== undefined ? { line2: input.line2 } : {}),
      ...(input.isDefault !== undefined ? { is_default: input.isDefault } : {}),
    })
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to save delivery address.");
  }

  return data;
}

/**
 * Updates an owned delivery address matching `addressId` and `profileId`.
 */
export async function updateAddress(
  client: TypedSupabaseClient,
  profileId: string,
  addressId: string,
  input: UpdateAddressInput
): Promise<Tables<"addresses">> {
  const { data, error } = await client
    .from("addresses")
    .update({
      ...(input.localityId !== undefined ? { locality_id: input.localityId } : {}),
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.recipientName !== undefined ? { recipient_name: input.recipientName } : {}),
      ...(input.recipientPhone !== undefined ? { recipient_phone: input.recipientPhone } : {}),
      ...(input.line1 !== undefined ? { line1: input.line1 } : {}),
      ...(input.line2 !== undefined ? { line2: input.line2 } : {}),
      ...(input.landmark !== undefined ? { landmark: input.landmark } : {}),
      ...(input.pincode !== undefined ? { pincode: input.pincode } : {}),
      ...(input.isDefault !== undefined ? { is_default: input.isDefault } : {}),
    })
    .eq("id", addressId)
    .eq("profile_id", profileId)
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to update delivery address.");
  }

  return data;
}

/**
 * Deletes a delivery address owned by `profileId`, returning its deleted UUID.
 */
export async function deleteAddress(
  client: TypedSupabaseClient,
  profileId: string,
  addressId: string
): Promise<string> {
  const { data, error } = await client
    .from("addresses")
    .delete()
    .eq("id", addressId)
    .eq("profile_id", profileId)
    .select("id")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to delete delivery address.");
  }

  return data.id;
}

/** Updates caller's DPDP self-serve account deletion timestamp and optional reason. */
export async function updateProfileDeletionRequest(
  client: TypedSupabaseClient,
  userId: string,
  input: { readonly deletionRequestedAt: string | null; readonly deletionReason: string | null }
): Promise<Tables<"profiles">> {
  const { data, error } = await client
    .from("profiles")
    .update({
      deletion_requested_at: input.deletionRequestedAt,
      deletion_reason: input.deletionReason,
    })
    .eq("id", userId)
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to update account deletion request.");
  }

  return data;
}
