// src/lib/domain/vacations.types.ts
// Client-safe TypeScript contracts for Chef vacation scheduling and tiffin auto-extension summaries.

export interface ChefVacationView {
  readonly id: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly reason: string | null;
  readonly status: "active" | "cancelled";
  readonly createdAt: string;
}

export interface ChefVacationPortalState {
  readonly kitchenId: string;
  readonly kitchenName: string;
  readonly todayIst: string;
  readonly activeSubscriptionsCount: number;
  readonly vacations: readonly ChefVacationView[];
}

export interface ScheduleChefVacationResult {
  readonly vacation: ChefVacationView;
  readonly impactedSubscriptionsCount: number;
  readonly extendedMealsTotal: number;
}
