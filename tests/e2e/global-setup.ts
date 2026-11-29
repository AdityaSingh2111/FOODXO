// tests/e2e/global-setup.ts
// Seeds deterministic local development fixtures once before running Playwright E2E suites.
import { seedDevDemo } from "../../scripts/seed-dev-demo";

/**
 * Populates active localities, kitchens, published future IST schedules, merchant VPA config,
 * and demo Customer, Chef, and Admin accounts against the local loopback Supabase instance.
 */
async function globalSetup(): Promise<void> {
  await seedDevDemo();
}

export default globalSetup;
