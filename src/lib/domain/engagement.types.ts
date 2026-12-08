// src/lib/domain/engagement.types.ts
// Pure client-safe domain types for customer favorites and saved kitchen management.

export interface FavoriteKitchenSummary {
  readonly id: string;
  readonly slug: string;
  readonly displayName: string;
  readonly coverImageUrl: string | null;
  readonly isPureVeg: boolean;
  readonly isVerifiedChef: boolean;
  readonly isAcceptingOrders: boolean;
  readonly avgRating: number | null;
  readonly reviewCount: number;
}
