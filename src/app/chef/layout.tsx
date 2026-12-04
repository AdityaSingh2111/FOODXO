// src/app/chef/layout.tsx
// Role-gated Chef portal layout verifying active live-DB 'chef' role before exposing workspace UI.
import Link from "next/link";
import { redirect } from "next/navigation";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button, ErrorState, SubmitButton } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { PortalShell } from "@/features/navigation/portal-shell";
import { AppError } from "@/lib/errors/app-error";
import { signOutAction } from "@/server/actions/auth.actions";
import { authorize } from "@/server/auth/authorize";
import { logSafeSsrWarning } from "@/server/auth/safe-ssr-load";

import type { PortalNavDescriptor } from "@/features/navigation/portal-shell";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

const CHEF_NAV_ITEMS: readonly PortalNavDescriptor[] = [
  { id: "chef-overview", label: "Overview", href: routes.chef.dashboard, iconKey: "overview" },
  { id: "chef-prep", label: "Daily Prep", href: routes.chef.prep, iconKey: "prep" },
  { id: "chef-menu", label: "Menu", href: routes.chef.menu, iconKey: "menu" },
  {
    id: "chef-schedules",
    label: "Schedules",
    href: routes.chef.schedules,
    iconKey: "schedules",
  },
  { id: "chef-orders", label: "Orders", href: routes.chef.orders, iconKey: "orders" },
  { id: "chef-settings", label: "Settings", href: routes.customer.settings, iconKey: "config" },
];

/**
 * Enforces `'chef'` role authorization server-side without querying kitchen data if denied.
 */
export default async function ChefPortalLayout({ children }: { children: React.ReactNode }) {
  let outcome: "ok" | "unauthorized" | "forbidden" | "unavailable" = "ok";
  let actorUserId: string | undefined;

  try {
    const actor = await authorize({ requiredRole: "chef" });
    actorUserId = actor?.userId;
  } catch (error: unknown) {
    if (error instanceof AppError && error.code === "UNAUTHORIZED") {
      outcome = "unauthorized";
    } else if (error instanceof AppError && error.code === "FORBIDDEN") {
      outcome = "forbidden";
    } else {
      logSafeSsrWarning("chef.layout", error);
      outcome = "unavailable";
    }
  }

  if (outcome === "unauthorized") {
    redirect(`${routes.auth.login}?next=${encodeURIComponent(routes.chef.dashboard)}`);
  }

  if (outcome === "forbidden" || outcome === "unavailable") {
    const isUnavailable = outcome === "unavailable";
    return (
      <main className="bg-bg mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center gap-6 px-4 py-10">
        <div className="flex justify-center">
          <BrandLogo variant="full" size="md" />
        </div>
        <h1 className="sr-only">
          {isUnavailable ? "Chef portal unavailable" : "Chef access required"}
        </h1>
        <h2 className="sr-only">Account status</h2>
        <ErrorState
          title={
            isUnavailable ? "Temporarily unable to verify chef session" : "Chef access required"
          }
          description={
            isUnavailable
              ? "Please try refreshing in a moment. If this continues, return home or sign in again."
              : `Your ${brandConfig.name} account does not currently hold an active chef role for kitchen management.`
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild variant="outline" size="md">
                <Link href={routes.public.home}>Return to {brandConfig.name}</Link>
              </Button>
              <form action={signOutAction}>
                <SubmitButton variant="ghost" size="md" pendingLabel="Signing out…">
                  Sign out
                </SubmitButton>
              </form>
            </div>
          }
        />
      </main>
    );
  }

  return (
    <PortalShell
      userId={actorUserId}
      portalTitle="Chef Portal"
      mobileRoleLabel="Chef"
      homeHref={routes.chef.dashboard}
      navItems={CHEF_NAV_ITEMS}
      navAriaLabel="Chef navigation"
    >
      {children}
    </PortalShell>
  );
}
