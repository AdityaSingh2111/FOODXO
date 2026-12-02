// src/server/data/repositories/chef-verification.repo.ts
// Typed repository for strict-PII chef_private_profiles and staged chef_verification_requests workflows.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";
import { createServiceRoleClient } from "@/server/data/supabase/service";

import type { Tables, TablesInsert } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type ChefPrivateProfileRow = Tables<"chef_private_profiles">;
export type ChefVerificationRequestRow = Tables<"chef_verification_requests">;

export interface AdminChefVerificationJoinedRow {
  readonly request: ChefVerificationRequestRow;
  readonly kitchenDisplayName: string;
  readonly kitchenSlug: string;
  readonly kitchenVerified: boolean;
  readonly currentCoverImageUrl: string | null;
  readonly currentPrivateProfile: ChefPrivateProfileRow | null;
  readonly applicantEmail: string | null;
}

export interface UpsertPendingChefVerificationInput {
  readonly kitchenId: string;
  readonly userId: string;
  readonly legalFullName?: string | undefined;
  readonly gender?: string | undefined;
  readonly dateOfBirth?: string | undefined;
  readonly privatePhone?: string | undefined;
  readonly kycDocKey?: string | undefined;
  readonly fssaiDocKey?: string | undefined;
  readonly kitchenPhotoKey?: string | undefined;
  readonly publishKitchenPhoto?: boolean | undefined;
}

const reviewVerificationRpcSchema = z.object({
  request_id: z.string().uuid(),
  kitchen_id: z.string().uuid(),
  status: z.enum(["approved", "rejected"]),
  is_verified_chef: z.boolean(),
  cover_image_url: z.string().nullable(),
});
export type ReviewVerificationRpcResult = z.infer<typeof reviewVerificationRpcSchema>;

/** Reads the chef's own strict-RLS private PII profile row by `userId`, or null. */
export async function getChefPrivateProfileByUserId(
  client: TypedSupabaseClient,
  userId: string
): Promise<ChefPrivateProfileRow | null> {
  const { data, error } = await client
    .from("chef_private_profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw mapPostgresError(error, "Unable to load private chef profile.");
  return data;
}

/** Lists recent verification requests for `kitchenId` newest-first. */
export async function listChefVerificationRequestsByKitchen(
  client: TypedSupabaseClient,
  kitchenId: string,
  limit = 10
): Promise<ChefVerificationRequestRow[]> {
  const { data, error } = await client
    .from("chef_verification_requests")
    .select("*")
    .eq("kitchen_id", kitchenId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw mapPostgresError(error, "Unable to load chef verification requests.");
  return data ?? [];
}

/** Fetches a single verification request row by primary UUID, or null. */
export async function getChefVerificationRequestById(
  client: TypedSupabaseClient,
  requestId: string
): Promise<ChefVerificationRequestRow | null> {
  const { data, error } = await client
    .from("chef_verification_requests")
    .select("*")
    .eq("id", requestId)
    .maybeSingle();
  if (error) throw mapPostgresError(error, "Unable to load verification request.");
  return data;
}

/** Fetches the public URL slug for a kitchen by UUID, or null. */
export async function getKitchenSlugById(
  client: TypedSupabaseClient,
  kitchenId: string
): Promise<string | null> {
  const { data, error } = await client
    .from("kitchens")
    .select("slug")
    .eq("id", kitchenId)
    .maybeSingle();
  if (error) throw mapPostgresError(error, "Unable to resolve kitchen slug.");
  return data?.slug ?? null;
}

/** Creates or merges into the kitchen's single active `pending` verification request draft. */
export async function upsertPendingChefVerificationRequest(
  client: TypedSupabaseClient,
  input: UpsertPendingChefVerificationInput
): Promise<ChefVerificationRequestRow> {
  const { data: existing, error: fetchErr } = await client
    .from("chef_verification_requests")
    .select("*")
    .eq("kitchen_id", input.kitchenId)
    .eq("status", "pending")
    .maybeSingle();
  if (fetchErr) throw mapPostgresError(fetchErr, "Unable to inspect pending verification request.");

  const proposedPatch = {
    ...(input.legalFullName !== undefined ? { proposed_legal_full_name: input.legalFullName } : {}),
    ...(input.gender !== undefined ? { proposed_gender: input.gender } : {}),
    ...(input.dateOfBirth !== undefined ? { proposed_date_of_birth: input.dateOfBirth } : {}),
    ...(input.privatePhone !== undefined ? { proposed_private_phone: input.privatePhone } : {}),
    ...(input.kycDocKey !== undefined ? { proposed_kyc_doc_key: input.kycDocKey } : {}),
    ...(input.fssaiDocKey !== undefined ? { proposed_fssai_doc_key: input.fssaiDocKey } : {}),
    ...(input.kitchenPhotoKey !== undefined
      ? { proposed_kitchen_photo_key: input.kitchenPhotoKey }
      : {}),
    ...(input.publishKitchenPhoto !== undefined
      ? { publish_kitchen_photo: input.publishKitchenPhoto }
      : {}),
  };

  if (existing) {
    const { data: updated, error: updErr } = await client
      .from("chef_verification_requests")
      .update(proposedPatch)
      .eq("id", existing.id)
      .eq("status", "pending")
      .select("*")
      .single();
    if (updErr) throw mapPostgresError(updErr, "Unable to update pending verification request.");
    return updated;
  }

  const insertRow: TablesInsert<"chef_verification_requests"> = {
    kitchen_id: input.kitchenId,
    user_id: input.userId,
    status: "pending",
    publish_kitchen_photo: input.publishKitchenPhoto ?? true,
    ...proposedPatch,
  };
  const { data: inserted, error: insErr } = await client
    .from("chef_verification_requests")
    .insert(insertRow)
    .select("*")
    .single();
  if (insErr) throw mapPostgresError(insErr, "Unable to submit chef verification request.");
  return inserted;
}

/** Lists pending verification requests enriched with kitchen flags, current PII, and email for `aal2` admins. */
export async function listPendingAdminVerificationRequests(
  client: TypedSupabaseClient
): Promise<AdminChefVerificationJoinedRow[]> {
  const { data: requests, error } = await client
    .from("chef_verification_requests")
    .select("*")
    .eq("status", "pending")
    .order("updated_at", { ascending: false });
  if (error) throw mapPostgresError(error, "Unable to load pending verification requests.");

  const rows = requests ?? [];
  if (rows.length === 0) return [];

  const kitchenIds = [...new Set(rows.map((r) => r.kitchen_id))];
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const [kitchensRes, profilesRes] = await Promise.all([
    client
      .from("kitchens")
      .select("id, display_name, slug, is_verified_chef, cover_image_url")
      .in("id", kitchenIds),
    client.from("chef_private_profiles").select("*").in("user_id", userIds),
  ]);
  if (kitchensRes.error) throw mapPostgresError(kitchensRes.error, "Unable to load kitchens.");
  if (profilesRes.error) {
    throw mapPostgresError(profilesRes.error, "Unable to load chef private profiles.");
  }

  const kitchenById = new Map((kitchensRes.data ?? []).map((k) => [k.id, k] as const));
  const profileByUserId = new Map((profilesRes.data ?? []).map((p) => [p.user_id, p] as const));
  const emailByUserId = new Map<string, string>();
  try {
    const svc = createServiceRoleClient();
    const lookups = await Promise.all(
      userIds.map(async (uid) => {
        const { data } = await svc.auth.admin.getUserById(uid);
        return { uid, email: data.user?.email ?? null };
      })
    );
    for (const item of lookups) {
      if (item.email) emailByUserId.set(item.uid, item.email);
    }
  } catch {
    // Skipped gracefully when service-role env is unavailable in mocked unit tests.
  }

  return rows.map((request) => {
    const kitchen = kitchenById.get(request.kitchen_id);
    return {
      request,
      kitchenDisplayName: kitchen?.display_name ?? "Home Kitchen",
      kitchenSlug: kitchen?.slug ?? "",
      kitchenVerified: Boolean(kitchen?.is_verified_chef),
      currentCoverImageUrl: kitchen?.cover_image_url ?? null,
      currentPrivateProfile: profileByUserId.get(request.user_id) ?? null,
      applicantEmail: emailByUserId.get(request.user_id) ?? null,
    };
  });
}

/** Calls the `aal2` Admin `review_chef_verification_request` RPC to approve or reject atomically. */
export async function reviewChefVerificationRequestRpc(
  client: TypedSupabaseClient,
  input: {
    readonly requestId: string;
    readonly decision: "approved" | "rejected";
    readonly grantVerifiedBadge: boolean;
    readonly fssaiVerified: boolean;
    readonly coverImageUrl?: string | undefined;
    readonly adminNotes?: string | undefined;
  }
): Promise<ReviewVerificationRpcResult> {
  const { data, error } = await client.rpc("review_chef_verification_request", {
    p_request_id: input.requestId,
    p_decision: input.decision,
    p_grant_verified_badge: input.grantVerifiedBadge,
    p_fssai_verified: input.fssaiVerified,
    ...(input.coverImageUrl ? { p_cover_image_url: input.coverImageUrl } : {}),
    ...(input.adminNotes ? { p_admin_notes: input.adminNotes } : {}),
  });
  if (error) throw mapPostgresError(error, "Unable to process chef verification decision.");
  return reviewVerificationRpcSchema.parse(data);
}
