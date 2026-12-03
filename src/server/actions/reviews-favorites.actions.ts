// src/server/actions/reviews-favorites.actions.ts
// Authenticated Next.js Server Actions for verified order reviews, chef replies, moderation, and favorites.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { toggleFavoriteKitchen } from "@/server/domains/engagement/favorites.service";
import {
  moderateKitchenReview,
  replyToKitchenReview,
  submitOrderReview,
} from "@/server/domains/engagement/reviews.service";

import type { AppResult } from "@/lib/errors/app-error";
import type { Tables } from "@/server/data/database.types";

/** Submits a verified-buyer 1-5 star review for a delivered/completed order. */
export async function submitOrderReviewAction(
  input: unknown
): Promise<AppResult<Tables<"kitchen_reviews">>> {
  return runServerAction(async () => {
    const review = await submitOrderReview(input);
    revalidatePath(routes.customer.orderDetail(review.order_id));
    revalidatePath(routes.customer.orders);
    revalidatePath(routes.public.kitchens);
    revalidatePath(routes.public.home);
    return review;
  });
}

/** Posts a chef's single public reply to a verified customer review on their kitchen. */
export async function replyKitchenReviewAction(
  input: unknown
): Promise<AppResult<Tables<"kitchen_reviews">>> {
  return runServerAction(async () => {
    const updated = await replyToKitchenReview(input);
    revalidatePath(routes.public.kitchens);
    revalidatePath(routes.chef.orders);
    return updated;
  });
}

/** Hides or restores a review under `aal2` Admin moderation authority. */
export async function moderateKitchenReviewAction(
  input: unknown
): Promise<AppResult<Tables<"kitchen_reviews">>> {
  return runServerAction(async () => {
    const updated = await moderateKitchenReview(input);
    revalidatePath(routes.admin.promos);
    revalidatePath(routes.public.kitchens);
    return updated;
  });
}

/** Toggles saved favorite state for an approved kitchen on behalf of the caller. */
export async function toggleFavoriteKitchenAction(
  input: unknown
): Promise<AppResult<{ readonly kitchenId: string; readonly favorited: boolean }>> {
  return runServerAction(async () => {
    const res = await toggleFavoriteKitchen(input);
    revalidatePath(routes.public.kitchens);
    revalidatePath(routes.public.home);
    return res;
  });
}
