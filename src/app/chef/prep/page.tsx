// src/app/chef/prep/page.tsx
// Authenticated Chef Daily Batch Prep Sheet route (/chef/prep) combining tiffins and single pre-orders.
import { ChefHat } from "lucide-react";

import { EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { DailyPrepSheet } from "@/features/chef/daily-prep-sheet";
import { buildPageMetadata } from "@/lib/seo/metadata";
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

  let prepData: Awaited<ReturnType<typeof getChefDailyPrepSheet>> | null = null;
  try {
    prepData = await getChefDailyPrepSheet(safeDate);
  } catch {
    prepData = null;
  }

  if (!prepData) {
    return (
      <EmptyState
        icon={<ChefHat className="size-5" />}
        title="Kitchen profile required"
        description="Your chef account must be linked to an approved kitchen to view Daily Batch Prep counts."
      />
    );
  }

  return <DailyPrepSheet key={prepData.serviceDate} initialData={prepData} />;
}
