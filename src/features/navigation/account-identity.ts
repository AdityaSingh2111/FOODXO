// src/features/navigation/account-identity.ts
// Client-safe helpers deriving compact display initials and first names for header and sheet triggers.

/**
 * Formats 1–2 uppercase initials from a signed-in user's full name or email fallback.
 */
export function formatAccountInitials(
  userName: string | null | undefined,
  userEmail: string | null | undefined
): string | null {
  const cleanName = userName?.trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }

  const cleanEmail = userEmail?.trim();
  if (cleanEmail) {
    return cleanEmail.slice(0, 1).toUpperCase();
  }

  return null;
}

/**
 * Extracts a concise first-name label for desktop account triggers with clean email-prefix fallback.
 */
export function resolveAccountFirstName(
  userName: string | null | undefined,
  userEmail: string | null | undefined
): string {
  const cleanName = userName?.trim();
  if (cleanName) {
    const first = cleanName.split(/\s+/)[0];
    if (first) return first;
  }

  const cleanEmail = userEmail?.trim();
  if (cleanEmail) {
    const localPart = cleanEmail.split("@")[0]?.trim();
    if (localPart) return localPart;
  }

  return "Account";
}

