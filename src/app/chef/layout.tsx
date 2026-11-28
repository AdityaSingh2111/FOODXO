// src/app/chef/layout.tsx
// Role-gated Chef portal layout verifying active live-DB 'chef' role before exposing workspace UI.
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button, ErrorState } from "@/components/ui";
import { routes } from "@/config/routes";
import { PortalShell } from "@/features/navigation/portal-shell";
import { AppError } from "@/lib/errors/app-error";
import { signOutAction } from "@/server/actions/auth.actions";
import { authorize } from "@/server/auth/authorize";

import type { PortalNavDescriptor } from "@/features/navigation/portal-shell";

export const dynamic = "force-dynamic";

const CHEF_NAV_ITEMS: readonly PortalNavDescriptor[] = [
  { id: "chef-overview", label: "Overview", href: routes.chef.dashboard, iconKey: "overview" },
  { id: "chef-menu", label: "Menu", href: routes.chef.menu, iconKey: "menu" },
  {
    id: "chef-schedules",
    label: "Schedules",
    href: routes.chef.schedules,
    iconKey: "schedules",
  },
  { id: "chef-orders", label: "Orders", href: routes.chef.orders, iconKey: "orders" },
];

/**
 * Enforces `'chef'` role authorization server-side without querying kitchen data if denied.
 */
export default async function ChefPortalLayout({ children }: { children: React.ReactNode }) {
  let outcome: "ok" | "unauthorized" | "forbidden" = "ok";

  try {
    await authorize({ requiredRole: "chef" });
  } catch (error: unknown) {
    if (error instanceof AppError && error.code === "UNAUTHORIZED") {
      outcome = "unauthorized";
    } else {
      outcome = "forbidden";
    }
  }

  if (outcome === "unauthorized") {
    redirect(`${routes.auth.login}?next=${encodeURIComponent(routes.chef.dashboard)}`);
  }

  if (outcome === "forbidden") {
    return (
      <main className="bg-bg mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-4 py-10">
        <ErrorState
          title="Chef access required"
          description="Your account does not currently hold an active chef role for kitchen management."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild variant="outline" size="md">
                <Link href={routes.public.home}>Return to marketplace</Link>
              </Button>
              <form action={signOutAction}>
                <Button type="submit" variant="ghost" size="md">
                  Sign out
                </Button>
              </form>
            </div>
          }
        />
      </main>
    );
  }

  return (
    <PortalShell
      portalTitle="Chef Portal"
      homeHref={routes.chef.dashboard}
      navItems={CHEF_NAV_ITEMS}
      navAriaLabel="Chef navigation"
    >
      {children}
    </PortalShell>
  );
}
