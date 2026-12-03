// src/server/auth/cron.ts
// Re-exports central constant-time cron Bearer token verification from server/security/cron-auth.
import "server-only";

import { assertCronAuthorized } from "@/server/security/cron-auth";

export { assertCronAuthorized };

/** Validates `Authorization: Bearer <CRON_SECRET>` with constant-time byte equality. */
export const verifyCronAuthorization = assertCronAuthorized;
