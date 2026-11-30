// scripts/seed-dev-subscriptions.mjs
// Idempotent demo seeder for tiffin_plans (trial/weekly/monthly) and an active customer subscription.

const IST_OFFSET_MS = 5.5 * 3600 * 1000;

export const DEMO_ACTIVE_SUBSCRIPTION_NUMBER = "SUB-DEMO-ACTIVE-001";

const DEFAULT_WEEKLY_MENU = {
  mon: "Rajma Chawal, Jeera Aloo, 2 Phulkas, Boondi Raita",
  tue: "Kadhi Pakora, Steamed Rice, Bhindi Fry, 2 Phulkas",
  wed: "Dal Makhani, Jeera Rice, Aloo Gobhi, 2 Phulkas",
  thu: "Chole Masala, Jeera Rice, Boondi Raita, Mint Chutney",
  fri: "Palak Paneer, Yellow Dal Tadka, Rice, 2 Phulkas",
  sat: "Veg Biryani, Mirchi Ka Salan, Cucumber Raita",
};

const DEMO_TIFFIN_PLANS = [
  {
    name: "3-Day Trial Lunch Tiffin",
    planType: "trial_3d",
    mealSlot: "lunch",
    dietaryType: "veg",
    mealCredits: 3,
    pricePaise: 42000,
    cutoffTimeIst: "09:00:00",
  },
  {
    name: "Weekly 6-Meal Lunch Tiffin",
    planType: "weekly_6d",
    mealSlot: "lunch",
    dietaryType: "veg",
    mealCredits: 6,
    pricePaise: 78000,
    cutoffTimeIst: "09:00:00",
  },
  {
    name: "Monthly 24-Meal Lunch Tiffin",
    planType: "monthly_24d",
    mealSlot: "lunch",
    dietaryType: "veg",
    mealCredits: 24,
    pricePaise: 288000,
    cutoffTimeIst: "09:00:00",
  },
];

function getFutureMonSatIstDates(count) {
  const result = [];
  let cursorMs = Date.now() + IST_OFFSET_MS + 24 * 3600 * 1000;
  while (result.length < count) {
    const dt = new Date(cursorMs);
    if (dt.getUTCDay() !== 0) {
      result.push(dt.toISOString().slice(0, 10));
    }
    cursorMs += 24 * 3600 * 1000;
  }
  return result;
}

/**
 * Ensures demo tiffin plans exist on the primary approved kitchen and resets the active demo subscription.
 */
export async function ensureSampleSubscriptions(svc, opts) {
  const planIdByType = new Map();

  for (const plan of DEMO_TIFFIN_PLANS) {
    const { data: existing, error: selErr } = await svc
      .from("tiffin_plans")
      .select("id")
      .eq("kitchen_id", opts.primaryKitchenId)
      .eq("plan_type", plan.planType)
      .eq("meal_slot", plan.mealSlot)
      .maybeSingle();
    if (selErr) throw new Error(`Lookup tiffin_plan failed: ${selErr.message}`);

    const payload = {
      kitchen_id: opts.primaryKitchenId,
      name: plan.name,
      plan_type: plan.planType,
      meal_slot: plan.mealSlot,
      dietary_type: plan.dietaryType,
      meal_credits: plan.mealCredits,
      price_paise: plan.pricePaise,
      cutoff_time_ist: plan.cutoffTimeIst,
      weekly_menu: DEFAULT_WEEKLY_MENU,
      is_active: true,
    };

    if (existing) {
      const { error: updErr } = await svc
        .from("tiffin_plans")
        .update(payload)
        .eq("id", existing.id);
      if (updErr) throw new Error(`Update tiffin_plan failed: ${updErr.message}`);
      planIdByType.set(plan.planType, existing.id);
    } else {
      const { data: inserted, error: insErr } = await svc
        .from("tiffin_plans")
        .insert(payload)
        .select("id")
        .single();
      if (insErr) throw new Error(`Insert tiffin_plan failed: ${insErr.message}`);
      planIdByType.set(plan.planType, inserted.id);
    }
  }

  const weeklyPlanId = planIdByType.get("weekly_6d");
  if (!weeklyPlanId) throw new Error("Weekly demo plan failed to initialise.");

  const dates = getFutureMonSatIstDates(6);
  const startDate = dates[0];
  if (!startDate) throw new Error("Failed to compute demo subscription dates.");

  const nowIso = new Date().toISOString();
  const { data: existingSub, error: subSelErr } = await svc
    .from("tiffin_subscriptions")
    .select("id")
    .eq("subscription_number", DEMO_ACTIVE_SUBSCRIPTION_NUMBER)
    .maybeSingle();
  if (subSelErr) throw new Error(`Lookup demo subscription failed: ${subSelErr.message}`);

  let activeSubscriptionId;
  if (existingSub) {
    const { error: subUpdErr } = await svc
      .from("tiffin_subscriptions")
      .update({
        customer_id: opts.customerId,
        kitchen_id: opts.primaryKitchenId,
        plan_id: weeklyPlanId,
        address_id: opts.customerAddressId,
        status: "active",
        total_paise: 78000,
        total_credits: 6,
        remaining_credits: 6,
        start_date: startDate,
        upi_utr: "998877665544",
        payment_submitted_at: nowIso,
        verified_by: opts.adminId,
        verified_at: nowIso,
        admin_note: null,
      })
      .eq("id", existingSub.id);
    if (subUpdErr) throw new Error(`Update demo subscription failed: ${subUpdErr.message}`);
    activeSubscriptionId = existingSub.id;
  } else {
    const { data: insertedSub, error: subInsErr } = await svc
      .from("tiffin_subscriptions")
      .insert({
        subscription_number: DEMO_ACTIVE_SUBSCRIPTION_NUMBER,
        customer_id: opts.customerId,
        kitchen_id: opts.primaryKitchenId,
        plan_id: weeklyPlanId,
        address_id: opts.customerAddressId,
        status: "active",
        total_paise: 78000,
        total_credits: 6,
        remaining_credits: 6,
        start_date: startDate,
        upi_utr: "998877665544",
        payment_submitted_at: nowIso,
        verified_by: opts.adminId,
        verified_at: nowIso,
      })
      .select("id")
      .single();
    if (subInsErr) throw new Error(`Insert demo subscription failed: ${subInsErr.message}`);
    activeSubscriptionId = insertedSub.id;
  }

  await svc
    .from("subscription_meal_days")
    .delete()
    .eq("subscription_id", activeSubscriptionId)
    .not("service_date", "in", `(${dates.join(",")})`);
  const { error: daysErr } = await svc.from("subscription_meal_days").upsert(
    dates.map((serviceDate) => ({
      subscription_id: activeSubscriptionId,
      service_date: serviceDate,
      meal_slot: "lunch",
      status: "scheduled",
      cutoff_at: new Date(`${serviceDate}T09:00:00+05:30`).toISOString(),
      skipped_at: null,
    })),
    { onConflict: "subscription_id,service_date,meal_slot" }
  );
  if (daysErr) throw new Error(`Insert demo subscription_meal_days failed: ${daysErr.message}`);

  return { activeSubscriptionId, subscriptionNumber: DEMO_ACTIVE_SUBSCRIPTION_NUMBER };
}
