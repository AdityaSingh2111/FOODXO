// src/app/chef/prep/page.tsx
// Authenticated Chef Daily Batch Prep Sheet route (/chef/prep) combining tiffins and single pre-orders.
import { ChefHat } from "lucide-react";

import { SsrLoadFallback } from "@/components/patterns";
import { EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { DailyPrepSheet } from "@/features/chef/daily-prep-sheet";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { getChefDailyPrepSheet } from "@/server/domains/kitchens/daily-prep.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Daily Batch Prep Sheet",
  description: "Morning cooking counts combining recurring tiffins and confirmed single orders.",
  canonicalPath: routes.chef.prep,
  noIndex: true,
});

/** Role-gated Chef `/chef/prep` morning batch preparation view. */
export default async function ChefDailyPrepPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;
  const safeDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined;

  const result = await loadProtectedSsr(() => getChefDailyPrepSheet(safeDate), {
    context: "chef.prep",
    loginNextPath: routes.chef.prep,
  });

  if (!result.ok) {
    if (result.kind === "not_found") {
      return (
        <EmptyState
          icon={<ChefHat className="size-5" />}
          title="Kitchen profile required"
          description="Your chef account must be linked to an approved kitchen to view Daily Batch Prep counts."
        />
      );
    }
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load Daily Batch Prep Sheet"
        description="We could not retrieve today's batch prep counts right now. Please try again."
        homeHref={routes.chef.dashboard}
        homeLabel="Chef overview"
      />
    );
  }

  const prepData = result.data;

  return <DailyPrepSheet key={prepData.serviceDate} initialData={prepData} />;
}
