// scripts/seed-dev-partner.mjs
// Idempotent demo seeder for a submitted chef_onboarding_applications row and Today IST prep meal days.

const IST_OFFSET_MS = 5.5 * 3600 * 1000;
export const DEMO_PARTNER_APPLICANT_EMAIL = "partner-pending@demo.local";
export const DEMO_TODAY_SUB_NUMBER = "SUB-DEMO-TODAY-001";
export const DEMO_TODAY_SKIP_SUB_NUMBER = "SUB-DEMO-TODAY-SKIP-001";

function getIstDateOffset(daysAhead) {
  return new Date(Date.now() + IST_OFFSET_MS + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

async function ensureApplicantUserId(svc, email) {
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await svc.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Failed listing auth users: ${error.message}`);
    const found = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (found) return found.id;
    if (data.users.length < 200) break;
  }
  const { data: created, error: createErr } = await svc.auth.admin.createUser({
    email,
    password: "Password123!",
    email_confirm: true,
    user_metadata: { full_name: "Kavita Pending Chef (Demo)" },
  });
  if (createErr || !created.user) {
    throw new Error(
      `Failed creating partner applicant account: ${createErr?.message ?? "unknown"}`
    );
  }
  return created.user.id;
}

async function upsertTodaySubscription(svc, opts) {
  const nowIso = new Date().toISOString();
  const validUntil = getIstDateOffset(9);
  const skipsUsed = opts.dayStatus === "skipped" ? 1 : 0;
  const { data: existing } = await svc
    .from("tiffin_subscriptions")
    .select("id")
    .eq("subscription_number", opts.subNumber)
    .maybeSingle();

  let subId;
  if (existing) {
    const { error } = await svc
      .from("tiffin_subscriptions")
      .update({
        customer_id: opts.customerId,
        kitchen_id: opts.kitchenId,
        plan_id: opts.planId,
        address_id: opts.addressId,
        status: "active",
        total_paise: 42000,
        total_credits: 3,
        remaining_credits: 3,
        start_date: opts.todayIst,
        skips_used: skipsUsed,
        max_skips: 2,
        valid_until: validUntil,
        upi_utr: opts.utr,
        payment_submitted_at: nowIso,
        verified_by: opts.adminId,
        verified_at: nowIso,
      })
      .eq("id", existing.id);
    if (error) throw new Error(`Update prep demo subscription failed: ${error.message}`);
    subId = existing.id;
  } else {
    const { data: ins, error } = await svc
      .from("tiffin_subscriptions")
      .insert({
        subscription_number: opts.subNumber,
        customer_id: opts.customerId,
        kitchen_id: opts.kitchenId,
        plan_id: opts.planId,
        address_id: opts.addressId,
        status: "active",
        total_paise: 42000,
        total_credits: 3,
        remaining_credits: 3,
        start_date: opts.todayIst,
        skips_used: skipsUsed,
        max_skips: 2,
        valid_until: validUntil,
        upi_utr: opts.utr,
        payment_submitted_at: nowIso,
        verified_by: opts.adminId,
        verified_at: nowIso,
      })
      .select("id")
      .single();
    if (error) throw new Error(`Insert prep demo subscription failed: ${error.message}`);
    subId = ins.id;
  }

  await svc
    .from("subscription_meal_days")
    .delete()
    .eq("subscription_id", subId)
    .neq("service_date", opts.todayIst);
  const { error: dayErr } = await svc.from("subscription_meal_days").upsert(
    {
      subscription_id: subId,
      service_date: opts.todayIst,
      meal_slot: "lunch",
      status: opts.dayStatus,
      cutoff_at: new Date(`${opts.todayIst}T09:00:00+05:30`).toISOString(),
      skipped_at: opts.dayStatus === "skipped" ? nowIso : null,
    },
    { onConflict: "subscription_id,service_date,meal_slot" }
  );
  if (dayErr) throw new Error(`Insert prep demo meal day failed: ${dayErr.message}`);
}

/**
 * Populates one `submitted` chef onboarding application and active Today IST tiffin meals for `/chef/prep`.
 */
export async function ensureSamplePartnerAndPrepFixtures(svc, opts) {
  const applicantId = await ensureApplicantUserId(svc, DEMO_PARTNER_APPLICANT_EMAIL);
  const checklist = {
    kitchenHygiene: true,
    fssaiCompliance: true,
    leakProofPackaging: true,
    slotReadiness: true,
    freshCookedOnly: true,
  };

  const { error: appErr } = await svc.from("chef_onboarding_applications").upsert(
    {
      user_id: applicantId,
      kitchen_name: "Annapurna Ghar Kitchen (Pending Review)",
      locality_id: opts.primaryLocalityId,
      address_line: "18B Maple Courtyard, Lane 4",
      latitude: 28.6155,
      longitude: 77.211,
      delivery_radius_km: 5.0,
      fssai_number: "13326099001122",
      cuisine_summary: "Daily vegetarian lunches with slow-simmered dal and whole-wheat rotis.",
      is_pure_veg: true,
      guidelines_checklist: checklist,
      guidelines_accepted_at: new Date().toISOString(),
      kyc_doc_keys: {},
      status: "submitted",
      admin_note: null,
    },
    { onConflict: "user_id" }
  );
  if (appErr) throw new Error(`Seed chef_onboarding_applications failed: ${appErr.message}`);

  const { data: trialPlan, error: planErr } = await svc
    .from("tiffin_plans")
    .select("id")
    .eq("kitchen_id", opts.primaryKitchenId)
    .eq("plan_type", "trial_3d")
    .eq("meal_slot", "lunch")
    .single();
  if (planErr || !trialPlan) {
    throw new Error(`Lookup trial_3d plan failed: ${planErr?.message ?? "missing"}`);
  }

  const todayIst = getIstDateOffset(0);
  await upsertTodaySubscription(svc, {
    subNumber: DEMO_TODAY_SUB_NUMBER,
    customerId: opts.customerId,
    kitchenId: opts.primaryKitchenId,
    planId: trialPlan.id,
    addressId: opts.customerAddressId,
    adminId: opts.adminId,
    todayIst,
    utr: "998877665501",
    dayStatus: "scheduled",
  });
  await upsertTodaySubscription(svc, {
    subNumber: DEMO_TODAY_SKIP_SUB_NUMBER,
    customerId: opts.customerId,
    kitchenId: opts.primaryKitchenId,
    planId: trialPlan.id,
    addressId: opts.customerAddressId,
    adminId: opts.adminId,
    todayIst,
    utr: "998877665502",
    dayStatus: "skipped",
  });

  const seedEmails = [
    "demand-seed-1@example.test",
    "demand-seed-2@example.test",
    "demand-seed-3@example.test",
  ];
  await svc.from("location_demand_waitlist").delete().in("contact_email", seedEmails);
  const { error: demandErr } = await svc.from("location_demand_waitlist").insert([
    {
      contact_email: "demand-seed-1@example.test",
      latitude: 28.6304,
      longitude: 77.0812,
      area_label: "West Corridor Block A",
      postal_code: "110058",
    },
    {
      contact_email: "demand-seed-2@example.test",
      latitude: 28.6311,
      longitude: 77.0825,
      area_label: "West Corridor Block A",
      postal_code: "110058",
    },
    {
      contact_email: "demand-seed-3@example.test",
      latitude: 28.4595,
      longitude: 77.0266,
      area_label: "South Tech Enclave",
      postal_code: "122002",
    },
  ]);
  if (demandErr) throw new Error(`Seed location_demand_waitlist failed: ${demandErr.message}`);
}
