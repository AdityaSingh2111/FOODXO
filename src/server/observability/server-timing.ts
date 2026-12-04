// src/server/observability/server-timing.ts
// Lightweight zero-dependency Server-Timing profiler emitting coarse integer-ms headers safely.
import "server-only";

export type ServerTimingCategory = "auth" | "cache" | "db";

export interface ServerTimer {
  /** Measures an async step and records rounded duration under a coarse category. */
  measure<T>(category: ServerTimingCategory, fn: () => Promise<T>): Promise<T>;
  /** Records a non-negative duration in milliseconds under a coarse category. */
  record(category: ServerTimingCategory, durationMs: number): void;
  /** Formats coarse categories and total elapsed duration as a valid `Server-Timing` value. */
  toHeaderValue(): string;
  /** Sets the `Server-Timing` response header without duplicating or breaking responses. */
  apply<T extends Response>(response: T): T;
}

const CATEGORIES: readonly ServerTimingCategory[] = ["auth", "cache", "db"];

function toRoundedMs(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value);
}

/**
 * Creates a request-scoped timer emitting safe coarse `Server-Timing` metrics (`auth`, `cache`,
 * `db`, `total`) with zero PII, SQL statements, or high-cardinality labels.
 */
export function createServerTimer(): ServerTimer {
  const start = performance.now();
  const totals: Record<ServerTimingCategory, number> = { auth: 0, cache: 0, db: 0 };
  const recorded: Record<ServerTimingCategory, boolean> = { auth: false, cache: false, db: false };

  function record(category: ServerTimingCategory, durationMs: number): void {
    try {
      const safe = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
      totals[category] += safe;
      recorded[category] = true;
    } catch {
      // Never allow telemetry bookkeeping to disrupt business execution.
    }
  }

  async function measure<T>(category: ServerTimingCategory, fn: () => Promise<T>): Promise<T> {
    const t0 = performance.now();
    try {
      return await fn();
    } finally {
      record(category, performance.now() - t0);
    }
  }

  function toHeaderValue(): string {
    try {
      const parts: string[] = [];
      for (const category of CATEGORIES) {
        if (recorded[category]) {
          parts.push(`${category};dur=${String(toRoundedMs(totals[category]))}`);
        }
      }
      parts.push(`total;dur=${String(toRoundedMs(performance.now() - start))}`);
      return parts.join(", ");
    } catch {
      return "total;dur=0";
    }
  }

  function apply<T extends Response>(response: T): T {
    try {
      response.headers.set("Server-Timing", toHeaderValue());
    } catch {
      // Telemetry failures must never disrupt API responses.
    }
    return response;
  }

  return { measure, record, toHeaderValue, apply };
}
