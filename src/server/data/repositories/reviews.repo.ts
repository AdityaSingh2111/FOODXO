// src/server/data/repositories/reviews.repo.ts
// Typed repository for verified-buyer kitchen reviews, chef replies, and aal2 moderation.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { PublicKitchenReviewView } from "@/lib/domain/growth.types";
import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type PublicKitchenReviewRow = Pick<
  Tables<"kitchen_reviews">,
  "id" | "rating" | "tags" | "comment" | "chef_reply" | "chef_replied_at" | "created_at"
> & {
  readonly profiles?: { readonly full_name: string } | null;
};

export interface JoinedKitchenReviewRow extends Tables<"kitchen_reviews"> {
  readonly profiles?: { readonly full_name: string } | null;
}

/** Converts a joined kitchen review row into a PII-safe public storefront view. */
export function toPublicKitchenReviewView(row: PublicKitchenReviewRow): PublicKitchenReviewView {
  return {
    id: row.id,
    reviewerName: formatSafeReviewerLabel(row.profiles?.full_name),
    rating: row.rating,
    tags: row.tags,
    comment: row.comment,
    chefReply: row.chef_reply,
    chefRepliedAt: row.chef_replied_at,
    createdAt: row.created_at,
  };
}

/** Formats reviewer display label safely using first name + optional last initial (zero PII leak). */
export function formatSafeReviewerLabel(fullName: string | null | undefined): string {
  const clean = (fullName ?? "").trim();
  if (!clean) return "Verified Diner";
  const parts = clean.split(/\s+/);
  const first = parts[0] ?? "Verified";
  const secondInitial = parts.length > 1 && parts[1]?.[0] ? ` ${parts[1][0].toUpperCase()}.` : "";
  return `${first}${secondInitial}`;
}

/** Fetches the single review attached to `orderId`, or `null` when the order has not been reviewed. */
export async function getKitchenReviewByOrderIdRepo(
  client: TypedSupabaseClient,
  orderId: string
): Promise<Tables<"kitchen_reviews"> | null> {
  const { data, error } = await client
    .from("kitchen_reviews")
    .select("*")
    .eq("order_id", orderId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch order review.");
  }
  return data;
}

/** Fetches a single kitchen review by UUID, or `null` when unavailable. */
export async function getKitchenReviewByIdRepo(
  client: TypedSupabaseClient,
  reviewId: string
): Promise<Tables<"kitchen_reviews"> | null> {
  const { data, error } = await client
    .from("kitchen_reviews")
    .select("*")
    .eq("id", reviewId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch review.");
  }
  return data;
}

/** Lists latest visible customer reviews for a public kitchen storefront (zero private PII). */
export async function listVisibleKitchenReviewsRepo(
  client: TypedSupabaseClient,
  kitchenId: string,
  limit = 12
): Promise<PublicKitchenReviewRow[]> {
  const { data, error } = await client
    .from("kitchen_reviews")
    .select(
      "id, rating, tags, comment, chef_reply, chef_replied_at, created_at, profiles(full_name)"
    )
    .eq("kitchen_id", kitchenId)
    .eq("is_hidden", false)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to load kitchen reviews.");
  }
  return (data ?? []) as unknown as PublicKitchenReviewRow[];
}

/** Lists latest reviews for an authenticated chef's own kitchen or admin review queue. */
export async function listKitchenReviewsForModerationRepo(
  client: TypedSupabaseClient,
  kitchenId: string,
  limit = 25
): Promise<JoinedKitchenReviewRow[]> {
  const { data, error } = await client
    .from("kitchen_reviews")
    .select("*, profiles(full_name)")
    .eq("kitchen_id", kitchenId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to list kitchen reviews.");
  }
  return (data ?? []) as unknown as JoinedKitchenReviewRow[];
}

/** Inserts a verified customer review after RLS/app verification of order delivery. */
export async function insertKitchenReviewRepo(
  client: TypedSupabaseClient,
  input: {
    readonly orderId: string;
    readonly kitchenId: string;
    readonly customerId: string;
    readonly rating: number;
    readonly tags: readonly string[];
    readonly comment?: string | undefined;
  }
): Promise<Tables<"kitchen_reviews">> {
  const { data, error } = await client
    .from("kitchen_reviews")
    .insert({
      order_id: input.orderId,
      kitchen_id: input.kitchenId,
      customer_id: input.customerId,
      rating: input.rating,
      tags: [...input.tags],
      comment: input.comment ?? null,
    })
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to save order review.");
  }
  return data;
}

/** Records a chef's single public reply cleanly using service-role after verifying kitchen ownership. */
export async function saveChefReviewReplyRepo(
  serviceClient: TypedSupabaseClient,
  reviewId: string,
  reply: string
): Promise<Tables<"kitchen_reviews">> {
  const { data, error } = await serviceClient
    .from("kitchen_reviews")
    .update({
      chef_reply: reply,
      chef_replied_at: new Date().toISOString(),
    })
    .eq("id", reviewId)
    .is("chef_reply", null)
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to post chef reply.");
  }
  return data;
}

/** Toggles `is_hidden` on a review strictly under `aal2` Admin moderation RLS. */
export async function setKitchenReviewHiddenRepo(
  client: TypedSupabaseClient,
  reviewId: string,
  isHidden: boolean
): Promise<Tables<"kitchen_reviews">> {
  const { data, error } = await client
    .from("kitchen_reviews")
    .update({ is_hidden: isHidden })
    .eq("id", reviewId)
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to update review visibility.");
  }
  return data;
}
