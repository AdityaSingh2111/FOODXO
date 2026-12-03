// src/lib/domain/tiffin-plan.ts
// Pure domain model and Zod-safe mapper for active tiffin plan storefront views.
import { weeklyMenuSchema } from "@/lib/validation";

import type { WeeklyMenu } from "@/lib/validation";

export interface RawTiffinPlanInput {
  readonly id: string;
  readonly kitchen_id: string;
  readonly name: string;
  readonly plan_type: string;
  readonly meal_slot: string;
  readonly dietary_type: string;
  readonly service_days: string;
  readonly max_skips: number;
  readonly meal_credits: number;
  readonly price_paise: number;
  readonly cutoff_time_ist: string;
  readonly weekly_menu: unknown;
}

export interface TiffinPlanView {
  readonly id: string;
  readonly kitchenId: string;
  readonly name: string;
  readonly planType: "trial_3d" | "weekly_6d" | "monthly_24d";
  readonly mealSlot: "breakfast" | "lunch" | "dinner";
  readonly dietaryType: "veg" | "egg" | "non_veg";
  readonly serviceDays: "everyday" | "weekdays_6d";
  readonly maxSkips: number;
  readonly mealCredits: number;
  readonly pricePaise: number;
  readonly cutoffTimeIst: string;
  readonly weeklyMenu: WeeklyMenu;
}

export const DEFAULT_TIFFIN_WEEKLY_MENU: WeeklyMenu = {
  mon: "Homestyle thali",
  tue: "Homestyle thali",
  wed: "Homestyle thali",
  thu: "Homestyle thali",
  fri: "Homestyle thali",
  sat: "Homestyle weekend special",
  sun: "Sunday homestyle special thali",
};

/** Maps a persisted `tiffin_plans` row into a normalised client/storefront `TiffinPlanView`. */
export function mapTiffinPlanRow(row: RawTiffinPlanInput): TiffinPlanView {
  const menuParsed = weeklyMenuSchema.safeParse(row.weekly_menu);
  const planType =
    row.plan_type === "trial_3d" || row.plan_type === "monthly_24d" ? row.plan_type : "weekly_6d";
  const mealSlot =
    row.meal_slot === "breakfast" || row.meal_slot === "dinner" ? row.meal_slot : "lunch";
  const dietaryType =
    row.dietary_type === "egg" || row.dietary_type === "non_veg" ? row.dietary_type : "veg";
  const serviceDays = row.service_days === "weekdays_6d" ? "weekdays_6d" : "everyday";

  return {
    id: row.id,
    kitchenId: row.kitchen_id,
    name: row.name,
    planType,
    mealSlot,
    dietaryType,
    serviceDays,
    maxSkips: row.max_skips,
    mealCredits: row.meal_credits,
    pricePaise: row.price_paise,
    cutoffTimeIst: row.cutoff_time_ist,
    weeklyMenu: menuParsed.success ? menuParsed.data : DEFAULT_TIFFIN_WEEKLY_MENU,
  };
}
