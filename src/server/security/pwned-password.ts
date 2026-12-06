// src/server/security/pwned-password.ts
// Privacy-preserving HaveIBeenPwned (HIBP) k-anonymity password breach check with fail-open timeout.
import "server-only";

import { createHash } from "node:crypto";

import { AppError } from "@/lib/errors/app-error";

const HIBP_RANGE_URL = "https://api.pwnedpasswords.com/range";
const HIBP_TIMEOUT_MS = 1500;

function logHibpWarning(event: string, status?: number): void {
  if (typeof process !== "undefined" && typeof process.stderr?.write === "function") {
    process.stderr.write(
      `${JSON.stringify({
        level: "warn",
        event,
        ...(status !== undefined ? { status } : {}),
      })}\n`
    );
  }
}

/**
 * Checks whether `password` appears in HaveIBeenPwned using k-anonymity (sends only the first
 * 5 uppercase SHA-1 hex characters). Fails open (`false`) on network errors or timeouts so an
 * external outage never blocks sign-ups or password resets.
 */
export async function isPasswordBreached(password: string): Promise<boolean> {
  const sha1Hex = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = sha1Hex.slice(0, 5);
  const targetSuffix = sha1Hex.slice(5);

  try {
    const response = await fetch(`${HIBP_RANGE_URL}/${prefix}`, {
      method: "GET",
      headers: {
        "Add-Padding": "true",
        "User-Agent": "HomeFood-AuthCheck/1.0",
      },
      signal: AbortSignal.timeout(HIBP_TIMEOUT_MS),
    });

    if (!response.ok) {
      logHibpWarning("hibp_range_http_error", response.status);
      return false;
    }

    const body = await response.text();
    const lines = body.split(/\r?\n/);

    for (const rawLine of lines) {
      const colonIdx = rawLine.indexOf(":");
      if (colonIdx <= 0) continue;
      const lineSuffix = rawLine.slice(0, colonIdx).trim().toUpperCase();
      if (lineSuffix !== targetSuffix) continue;

      const count = Number.parseInt(rawLine.slice(colonIdx + 1).trim(), 10);
      return Number.isFinite(count) && count > 0;
    }

    return false;
  } catch {
    logHibpWarning("hibp_range_network_error");
    return false;
  }
}

/**
 * Rejects breached passwords with a typed `VALIDATION_ERROR` `AppError`.
 * Skips outbound network requests inside Vitest unless `{ forceInTest: true }` is passed.
 */
export async function assertPasswordNotBreached(
  password: string,
  options?: { readonly forceInTest?: boolean | undefined }
): Promise<void> {
  if (process.env.VITEST === "true" && options?.forceInTest !== true) {
    return;
  }

  const breached = await isPasswordBreached(password);
  if (breached) {
    throw new AppError(
      "VALIDATION_ERROR",
      "This password has appeared in a known data breach or is too easy to guess. Choose a stronger, unique password."
    );
  }
}
