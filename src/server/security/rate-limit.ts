// src/server/security/rate-limit.ts
// Zero-dependency sliding/fixed window rate limiter via Upstash Redis REST pipeline with memory fallback.
import "server-only";

import { getServerEnv } from "@/config/env.server";
import { AppError } from "@/lib/errors/app-error";

export interface RateLimitInput {
  readonly key: string;
  readonly limit: number;
  readonly windowSeconds: number;
}

export interface RateLimitResult {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly resetAtEpochSeconds: number;
  readonly retryAfterSeconds: number;
}

interface MemoryBucket {
  count: number;
  expiresAtMs: number;
}

const MAX_MEMORY_BUCKETS = 2000;
const UPSTASH_TIMEOUT_MS = 1500;
const memoryStore = new Map<string, MemoryBucket>();
let warnedProductionMemoryFallback = false;

/** Clears the local in-memory rate-limit store (strictly for deterministic unit tests). */
export function resetInMemoryRateLimitStore(): void {
  memoryStore.clear();
}

function logRateLimitWarning(event: string, status?: number): void {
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

function checkInMemoryRateLimit(input: RateLimitInput, nowMs: number): RateLimitResult {
  const existing = memoryStore.get(input.key);
  const windowMs = input.windowSeconds * 1000;

  if (!existing || existing.expiresAtMs <= nowMs) {
    if (memoryStore.size >= MAX_MEMORY_BUCKETS) {
      const oldestKey = memoryStore.keys().next().value;
      if (oldestKey !== undefined) memoryStore.delete(oldestKey);
    }
    const expiresAtMs = nowMs + windowMs;
    memoryStore.set(input.key, { count: 1, expiresAtMs });
    return {
      allowed: true,
      remaining: Math.max(0, input.limit - 1),
      resetAtEpochSeconds: Math.ceil(expiresAtMs / 1000),
      retryAfterSeconds: 0,
    };
  }

  existing.count += 1;
  const resetAtEpochSeconds = Math.ceil(existing.expiresAtMs / 1000);
  const retryAfterSeconds = Math.max(1, Math.ceil((existing.expiresAtMs - nowMs) / 1000));
  const allowed = existing.count <= input.limit;

  return {
    allowed,
    remaining: Math.max(0, input.limit - existing.count),
    resetAtEpochSeconds,
    retryAfterSeconds: allowed ? 0 : retryAfterSeconds,
  };
}

interface UpstashPipelineItem {
  readonly result?: unknown;
  readonly error?: unknown;
}

async function checkUpstashRateLimit(
  baseUrl: string,
  token: string,
  input: RateLimitInput,
  nowSec: number
): Promise<RateLimitResult> {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/pipeline`;
  const prefixedKey = `rl:${input.key}`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", prefixedKey],
        ["EXPIRE", prefixedKey, String(input.windowSeconds), "NX"],
        ["TTL", prefixedKey],
      ]),
      signal: AbortSignal.timeout(UPSTASH_TIMEOUT_MS),
    });

    if (!response.ok) {
      logRateLimitWarning("rate_limit_upstash_http_error", response.status);
      return {
        allowed: true,
        remaining: Math.max(1, input.limit - 1),
        resetAtEpochSeconds: nowSec + input.windowSeconds,
        retryAfterSeconds: 0,
      };
    }

    const rawBody = (await response.json()) as unknown;
    if (!Array.isArray(rawBody) || rawBody.length < 3) {
      logRateLimitWarning("rate_limit_upstash_malformed_response");
      return {
        allowed: true,
        remaining: Math.max(1, input.limit - 1),
        resetAtEpochSeconds: nowSec + input.windowSeconds,
        retryAfterSeconds: 0,
      };
    }

    const countItem = rawBody[0] as UpstashPipelineItem;
    const ttlItem = rawBody[2] as UpstashPipelineItem;
    const count =
      typeof countItem?.result === "number" ? countItem.result : Number(countItem?.result);
    const ttlRaw = typeof ttlItem?.result === "number" ? ttlItem.result : Number(ttlItem?.result);

    if (!Number.isFinite(count) || count <= 0) {
      logRateLimitWarning("rate_limit_upstash_invalid_counter");
      return {
        allowed: true,
        remaining: Math.max(1, input.limit - 1),
        resetAtEpochSeconds: nowSec + input.windowSeconds,
        retryAfterSeconds: 0,
      };
    }

    const ttl = Number.isFinite(ttlRaw) && ttlRaw > 0 ? ttlRaw : input.windowSeconds;
    const allowed = count <= input.limit;

    return {
      allowed,
      remaining: Math.max(0, input.limit - count),
      resetAtEpochSeconds: nowSec + ttl,
      retryAfterSeconds: allowed ? 0 : ttl,
    };
  } catch {
    logRateLimitWarning("rate_limit_upstash_network_error");
    return {
      allowed: true,
      remaining: Math.max(1, input.limit - 1),
      resetAtEpochSeconds: nowSec + input.windowSeconds,
      retryAfterSeconds: 0,
    };
  }
}

/**
 * Evaluates a rate limit window via Upstash Redis REST pipeline when configured, falling back to
 * bounded in-memory counters locally and failing open cleanly if Upstash is unreachable.
 */
export async function checkRateLimit(input: RateLimitInput): Promise<RateLimitResult> {
  const safeLimit = Math.max(1, Math.floor(input.limit));
  const safeWindow = Math.max(1, Math.floor(input.windowSeconds));
  const normalized: RateLimitInput = { ...input, limit: safeLimit, windowSeconds: safeWindow };

  const env = getServerEnv();
  const upstashUrl = env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  const nowMs = Date.now();

  if (upstashUrl && upstashToken) {
    return checkUpstashRateLimit(upstashUrl, upstashToken, normalized, Math.floor(nowMs / 1000));
  }

  if (process.env.VERCEL_ENV === "production" && !warnedProductionMemoryFallback) {
    warnedProductionMemoryFallback = true;
    logRateLimitWarning("rate_limit_upstash_unconfigured_in_production");
  }

  return checkInMemoryRateLimit(normalized, nowMs);
}

/** Formats standard `X-RateLimit-*` and conditional `Retry-After` HTTP response headers. */
export function buildRateLimitHeaders(
  result: RateLimitResult,
  limit: number
): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(result.resetAtEpochSeconds),
    ...(result.allowed ? {} : { "Retry-After": String(Math.max(1, result.retryAfterSeconds)) }),
  };
}

/** Enforces a rate limit in Server Actions / domain gates, throwing typed `RATE_LIMITED` `AppError`. */
export async function enforceActionRateLimit(
  input: RateLimitInput,
  friendlyMessage?: string
): Promise<void> {
  const result = await checkRateLimit(input);
  if (!result.allowed) {
    throw new AppError(
      "RATE_LIMITED",
      friendlyMessage ??
        `Too many requests. Please wait ${String(Math.max(1, result.retryAfterSeconds))} seconds and try again.`,
      { retryAfterSeconds: result.retryAfterSeconds }
    );
  }
}
