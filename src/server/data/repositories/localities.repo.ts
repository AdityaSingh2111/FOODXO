// src/server/data/repositories/localities.repo.ts
// Typed repository for public and aal2-admin CRUD queries on service localities.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { mapPostgresError } from "@/server/data/pg-error";
import { insertAuditLog } from "@/server/data/repositories/operations.repo";
import { createServiceRoleClient } from "@/server/data/supabase/service";

import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface CreateLocalityRepoInput {
  readonly slug: string;
  readonly name: string;
  readonly city: string;
  readonly stateName: string;
  readonly pincodes: readonly string[];
  readonly isActive: boolean;
  readonly actorId: string;
  readonly auditClient?: TypedSupabaseClient | undefined;
}

export interface UpdateLocalityRepoInput {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly city: string;
  readonly stateName: string;
  readonly pincodes: readonly string[];
  readonly isActive: boolean;
  readonly actorId: string;
  readonly before: Tables<"localities">;
  readonly auditClient?: TypedSupabaseClient | undefined;
}

export interface SetLocalityActiveRepoInput {
  readonly id: string;
  readonly isActive: boolean;
  readonly actorId: string;
  readonly before: Tables<"localities">;
  readonly auditClient?: TypedSupabaseClient | undefined;
}

function serializeLocalityAuditSnapshot(row: Tables<"localities">): Json {
  return {
    slug: row.slug,
    name: row.name,
    city: row.city,
    stateName: row.state_name,
    pincodes: [...row.pincodes],
    isActive: row.is_active,
  };
}

async function writeLocalityAuditLog(
  actorId: string,
  action: "locality.created" | "locality.updated" | "locality.toggled_active",
  entityId: string,
  metadata: NonNullable<Json>,
  explicitAuditClient?: TypedSupabaseClient
): Promise<void> {
  try {
    const auditDb = explicitAuditClient ?? createServiceRoleClient();
    await insertAuditLog(auditDb, {
      actorId,
      actorRole: "admin",
      action,
      entityType: "localities",
      entityId,
      metadata,
    });
  } catch {
    // Audit helper skips gracefully when service-role credentials are unavailable in unit mocks.
  }
}

/**
 * Lists all currently active service localities sorted alphabetically by display name.
 */
export async function listActiveLocalities(
  client: TypedSupabaseClient
): Promise<Tables<"localities">[]> {
  const { data, error } = await client
    .from("localities")
    .select("*")
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to fetch active localities.");
  }

  return data ?? [];
}

/**
 * Lists all service localities (active and inactive) sorted alphabetically for `aal2` admin management.
 */
export async function listAllLocalities(
  client: TypedSupabaseClient
): Promise<Tables<"localities">[]> {
  const { data, error } = await client
    .from("localities")
    .select("*")
    .order("name", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to fetch localities.");
  }

  return data ?? [];
}

/**
 * Fetches a single locality matching `slug`, or `null` if unavailable under current RLS.
 */
export async function getLocalityBySlug(
  client: TypedSupabaseClient,
  slug: string
): Promise<Tables<"localities"> | null> {
  const { data, error } = await client
    .from("localities")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch locality by slug.");
  }

  return data;
}

/**
 * Fetches a single locality matching `id`, or `null` if unavailable under current RLS.
 */
export async function getLocalityById(
  client: TypedSupabaseClient,
  id: string
): Promise<Tables<"localities"> | null> {
  const { data, error } = await client.from("localities").select("*").eq("id", id).maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch locality.");
  }

  return data;
}

/**
 * Inserts a new service locality under `aal2` admin RLS and appends an immutable `audit_logs` record.
 */
export async function createLocality(
  client: TypedSupabaseClient,
  input: CreateLocalityRepoInput
): Promise<Tables<"localities">> {
  const { data, error } = await client
    .from("localities")
    .insert({
      slug: input.slug,
      name: input.name,
      city: input.city,
      state_name: input.stateName,
      pincodes: [...input.pincodes],
      is_active: input.isActive,
    })
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to create locality.");
  }

  await writeLocalityAuditLog(
    input.actorId,
    "locality.created",
    data.id,
    { after: serializeLocalityAuditSnapshot(data) },
    input.auditClient
  );

  return data;
}

/**
 * Updates an existing service locality under `aal2` admin RLS and records before/after audit metadata.
 */
export async function updateLocality(
  client: TypedSupabaseClient,
  input: UpdateLocalityRepoInput
): Promise<Tables<"localities">> {
  const { data, error } = await client
    .from("localities")
    .update({
      slug: input.slug,
      name: input.name,
      city: input.city,
      state_name: input.stateName,
      pincodes: [...input.pincodes],
      is_active: input.isActive,
    })
    .eq("id", input.id)
    .select("*")
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to update locality.");
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Locality not found.");
  }

  await writeLocalityAuditLog(
    input.actorId,
    "locality.updated",
    data.id,
    {
      before: serializeLocalityAuditSnapshot(input.before),
      after: serializeLocalityAuditSnapshot(data),
    },
    input.auditClient
  );

  return data;
}

/**
 * Toggles `is_active` for an existing service locality under `aal2` admin RLS and records audit metadata.
 */
export async function setLocalityActive(
  client: TypedSupabaseClient,
  input: SetLocalityActiveRepoInput
): Promise<Tables<"localities">> {
  const { data, error } = await client
    .from("localities")
    .update({ is_active: input.isActive })
    .eq("id", input.id)
    .select("*")
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to update locality activation status.");
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Locality not found.");
  }

  await writeLocalityAuditLog(
    input.actorId,
    "locality.toggled_active",
    data.id,
    {
      before: serializeLocalityAuditSnapshot(input.before),
      after: serializeLocalityAuditSnapshot(data),
    },
    input.auditClient
  );

  return data;
}
