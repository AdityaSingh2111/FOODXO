// scripts/seed-dev-subscriptions.mjs
// Idempotent demo seeder for 7-day everyday tiffin_plans (breakfast/lunch) and active customer subscription.

const IST_OFFSET_MS = 5.5 * 3600 * 1000;

export const DEMO_ACTIVE_SUBSCRIPTION_NUMBER = "SUB-DEMO-ACTIVE-001";

const DEFAULT_WEEKLY_MENU = {
  mon: "Rajma Chawal, Jeera Aloo, 2 Phulkas, Boondi Raita",
  tue: "Kadhi Pakora, Steamed Rice, Bhindi Fry, 2 Phulkas",
  wed: "Dal Makhani, Jeera Rice, Aloo Gobhi, 2 Phulkas",
  thu: "Chole Masala, Jeera Rice, Boondi Raita, Mint Chutney",
  fri: "Palak Paneer, Yellow Dal Tadka, Rice, 2 Phulkas",
  sat: "Veg Biryani, Mirchi Ka Salan, Cucumber Raita",
  sun: "Sunday Special Paneer Butter Masala, Jeera Pulao, 2 Laccha Parathas, Gulab Jamun",
};

const BREAKFAST_WEEKLY_MENU = {
  mon: "Kanda Poha, Peanuts & Masala Chai",
  tue: "Aloo Paratha with Fresh Curd & Pickle",
  wed: "Moong Dal Chilla with Mint Chutney",
  thu: "Vegetable Upma & Filter Coffee",
  fri: "Bedmi Poori & Hing Aloo Sabzi",
  sat: "Stuffed Paneer Paratha & Sweet Lassi",
  sun: "Sunday Special Chole Bhature & Chai",
};

const DEMO_TIFFIN_PLANS = [
  {
    name: "3-Day Trial Lunch Tiffin",
    planType: "trial_3d",
    mealSlot: "lunch",
    dietaryType: "veg",
    serviceDays: "everyday",
    maxSkips: 2,
    mealCredits: 3,
    pricePaise: 42000,
    cutoffTimeIst: "09:00:00",
    weeklyMenu: DEFAULT_WEEKLY_MENU,
  },
  {
    name: "Weekly 7-Day Everyday Lunch Tiffin",
    planType: "weekly_6d",
    mealSlot: "lunch",
    dietaryType: "veg",
    serviceDays: "everyday",
    maxSkips: 2,
    mealCredits: 7,
    pricePaise: 91000,
    cutoffTimeIst: "09:00:00",
    weeklyMenu: DEFAULT_WEEKLY_MENU,
  },
  {
    name: "Monthly Everyday Lunch Tiffin",
    planType: "monthly_24d",
    mealSlot: "lunch",
    dietaryType: "veg",
    serviceDays: "everyday",
    maxSkips: 2,
    mealCredits: 28,
    pricePaise: 336000,
    cutoffTimeIst: "09:00:00",
    weeklyMenu: DEFAULT_WEEKLY_MENU,
  },
  {
    name: "Weekly Everyday Breakfast Tiffin",
    planType: "weekly_6d",
    mealSlot: "breakfast",
    dietaryType: "veg",
    serviceDays: "everyday",
    maxSkips: 2,
    mealCredits: 7,
    pricePaise: 59500,
    cutoffTimeIst: "20:00:00",
    weeklyMenu: BREAKFAST_WEEKLY_MENU,
  },
];

function getFutureEverydayIstDates(count) {
  const result = [];
  let cursorMs = Date.now() + IST_OFFSET_MS + 24 * 3600 * 1000;
  for (let i = 0; i < count; i += 1) {
    result.push(new Date(cursorMs).toISOString().slice(0, 10));
    cursorMs += 24 * 3600 * 1000;
  }
  return result;
}

function addDaysIso(startIso, days) {
  const dt = new Date(`${startIso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Ensures 7-day everyday tiffin plans exist on the primary kitchen and resets the active demo subscription.
 */
export async function ensureSampleSubscriptions(svc, opts) {
  const planIdByKey = new Map();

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
      service_days: plan.serviceDays,
      max_skips: plan.maxSkips,
      meal_credits: plan.mealCredits,
      price_paise: plan.pricePaise,
      cutoff_time_ist: plan.cutoffTimeIst,
      weekly_menu: plan.weeklyMenu,
      is_active: true,
    };

    const key = `${plan.planType}:${plan.mealSlot}`;
    if (existing) {
      const { error: updErr } = await svc
        .from("tiffin_plans")
        .update(payload)
        .eq("id", existing.id);
      if (updErr) throw new Error(`Update tiffin_plan failed: ${updErr.message}`);
      planIdByKey.set(key, existing.id);
    } else {
      const { data: inserted, error: insErr } = await svc
        .from("tiffin_plans")
        .insert(payload)
        .select("id")
        .single();
      if (insErr) throw new Error(`Insert tiffin_plan failed: ${insErr.message}`);
      planIdByKey.set(key, inserted.id);
    }
  }

  const weeklyLunchPlanId = planIdByKey.get("weekly_6d:lunch");
  if (!weeklyLunchPlanId) throw new Error("Weekly everyday lunch demo plan failed to initialise.");

  const upcomingDates = getFutureEverydayIstDates(6);
  const todayIst = new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
  const deliveredDate = addDaysIso(todayIst, -1);
  const startDate = deliveredDate;
  const validUntil = addDaysIso(startDate, 7 + 2 + 4);

  const nowIso = new Date().toISOString();
  const { data: existingSub, error: subSelErr } = await svc
    .from("tiffin_subscriptions")
    .select("id")
    .eq("subscription_number", DEMO_ACTIVE_SUBSCRIPTION_NUMBER)
    .maybeSingle();
  if (subSelErr) throw new Error(`Lookup demo subscription failed: ${subSelErr.message}`);

  const subPayload = {
    customer_id: opts.customerId,
    kitchen_id: opts.primaryKitchenId,
    plan_id: weeklyLunchPlanId,
    address_id: opts.customerAddressId,
    status: "active",
    total_paise: 91000,
    total_credits: 7,
    remaining_credits: 6,
    start_date: startDate,
    skips_used: 0,
    max_skips: 2,
    valid_until: validUntil,
    upi_utr: "998877665544",
    payment_submitted_at: nowIso,
    verified_by: opts.adminId,
    verified_at: nowIso,
    admin_note: null,
  };

  let activeSubscriptionId;
  if (existingSub) {
    const { error: subUpdErr } = await svc
      .from("tiffin_subscriptions")
      .update(subPayload)
      .eq("id", existingSub.id);
    if (subUpdErr) throw new Error(`Update demo subscription failed: ${subUpdErr.message}`);
    activeSubscriptionId = existingSub.id;
  } else {
    const { data: insertedSub, error: subInsErr } = await svc
      .from("tiffin_subscriptions")
      .insert({ subscription_number: DEMO_ACTIVE_SUBSCRIPTION_NUMBER, ...subPayload })
      .select("id")
      .single();
    if (subInsErr) throw new Error(`Insert demo subscription failed: ${subInsErr.message}`);
    activeSubscriptionId = insertedSub.id;
  }

  const allSeedDates = [deliveredDate, ...upcomingDates];
  await svc.from("subscription_meal_days").delete().eq("subscription_id", activeSubscriptionId);
  const { error: daysErr } = await svc.from("subscription_meal_days").upsert(
    allSeedDates.map((serviceDate, idx) => ({
      subscription_id: activeSubscriptionId,
      service_date: serviceDate,
      meal_slot: "lunch",
      status: idx === 0 ? "delivered" : "scheduled",
      cutoff_at: new Date(`${serviceDate}T09:00:00+05:30`).toISOString(),
      skipped_at: null,
    })),
    { onConflict: "subscription_id,service_date,meal_slot" }
  );
  if (daysErr) throw new Error(`Insert demo subscription_meal_days failed: ${daysErr.message}`);

  return { activeSubscriptionId, subscriptionNumber: DEMO_ACTIVE_SUBSCRIPTION_NUMBER };
}
