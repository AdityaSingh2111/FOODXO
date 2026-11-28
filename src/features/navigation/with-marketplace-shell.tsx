// src/features/navigation/with-marketplace-shell.tsx
// Server wrapper resolving optional session status and rendering the responsive MarketplaceShell.
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { getOptionalSessionUser } from "@/server/auth/session";

export interface AuthenticatedMarketplaceShellProps {
  /** Page body rendered inside the shared navigation shell. */
  children: React.ReactNode;
}

/**
 * Async Server Component helper keeping public and customer pages decoupled from cookie session plumbing.
 */
export async function AuthenticatedMarketplaceShell({
  children,
}: AuthenticatedMarketplaceShellProps) {
  const user = await getOptionalSessionUser();

  return <MarketplaceShell isAuthenticated={user !== null}>{children}</MarketplaceShell>;
}
