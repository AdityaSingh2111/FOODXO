// src/app/admin/layout.tsx
// Strict AAL2 MFA-enforced Admin portal layout verifying live-DB 'admin' role and AAL2 session assurance.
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

const ADMIN_NAV_ITEMS: readonly PortalNavDescriptor[] = [
  { id: "admin-overview", label: "Overview", href: routes.admin.dashboard, iconKey: "overview" },
  { id: "admin-payments", label: "Payments", href: routes.admin.payments, iconKey: "payments" },
  { id: "admin-partners", label: "Partners", href: routes.admin.partners, iconKey: "partners" },
  { id: "admin-refunds", label: "Refunds", href: routes.admin.refunds, iconKey: "refunds" },
  { id: "admin-payouts", label: "Payouts", href: routes.admin.payouts, iconKey: "payouts" },
  { id: "admin-support", label: "Support", href: routes.admin.support, iconKey: "support" },
  { id: "admin-demand", label: "Demand", href: routes.admin.demand, iconKey: "demand" },
  {
    id: "admin-localities",
    label: "Localities",
    href: routes.admin.localities,
    iconKey: "localities",
  },
  {
    id: "admin-broadcasts",
    label: "Broadcasts",
    href: routes.admin.broadcasts,
    iconKey: "broadcasts",
  },
  { id: "admin-promos", label: "Promos", href: routes.admin.promos, iconKey: "promos" },
  { id: "admin-config", label: "Config", href: routes.admin.config, iconKey: "config" },
];

/**
 * Enforces `'admin'` role + `'aal2'` TOTP assurance server-side on every `/admin/*` route.
 */
export default async function AdminPortalLayout({ children }: { children: React.ReactNode }) {
  let outcome: "ok" | "unauthorized" | "mfa_required" | "forbidden" | "unavailable" = "ok";
  let actorUserId: string | undefined;

  try {
    const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true });
    actorUserId = actor?.userId;
  } catch (error: unknown) {
    if (error instanceof AppError) {
      if (error.code === "UNAUTHORIZED") {
        outcome = "unauthorized";
      } else if (error.code === "MFA_REQUIRED") {
        outcome = "mfa_required";
      } else if (error.code === "FORBIDDEN") {
        outcome = "forbidden";
      } else {
        logSafeSsrWarning("admin.layout", error);
        outcome = "unavailable";
      }
    } else {
      logSafeSsrWarning("admin.layout", error);
      outcome = "unavailable";
    }
  }

  if (outcome === "unauthorized") {
    redirect(`${routes.auth.login}?next=${encodeURIComponent(routes.admin.dashboard)}`);
  }

  if (outcome === "mfa_required") {
    redirect(`${routes.auth.mfaChallenge}?next=${encodeURIComponent(routes.admin.dashboard)}`);
  }

  if (outcome === "forbidden" || outcome === "unavailable") {
    const isUnavailable = outcome === "unavailable";
    return (
      <main className="bg-bg mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center gap-6 px-4 py-10">
        <div className="flex justify-center">
          <BrandLogo variant="full" size="md" />
        </div>
        <h1 className="sr-only">
          {isUnavailable ? "Admin portal unavailable" : "Admin access required"}
        </h1>
        <h2 className="sr-only">Account status</h2>
        <ErrorState
          title={
            isUnavailable ? "Temporarily unable to verify admin session" : "Admin access required"
          }
          description={
            isUnavailable
              ? "Please try refreshing in a moment. If this continues, return home or sign in again."
              : `Only verified ${brandConfig.name} operations administrators may view verification and refund queues.`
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
      portalTitle="Operations Admin"
      mobileRoleLabel="Admin"
      showAal2Badge
      homeHref={routes.admin.dashboard}
      navItems={ADMIN_NAV_ITEMS}
      navAriaLabel="Admin navigation"
    >
      {children}
    </PortalShell>
  );
}
