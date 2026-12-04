// src/lib/utils/idle-callback.ts
// Cross-browser idle-time scheduler using requestIdleCallback with bounded setTimeout fallback.
export interface ScheduleIdleWorkOptions {
  readonly timeoutMs?: number | undefined;
  readonly fallbackDelayMs?: number | undefined;
}

/**
 * Schedules non-urgent client background work after initial paint/idle (`requestIdleCallback`),
 * falling back cleanly to a short `setTimeout` when unavailable, and returns an idempotent cancel fn.
 */
export function scheduleIdleWork(
  task: () => void,
  options: ScheduleIdleWorkOptions = {}
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const { timeoutMs = 1200, fallbackDelayMs = 1 } = options;
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };

  if (typeof win.requestIdleCallback === "function") {
    let cancelled = false;
    const handle = win.requestIdleCallback(
      () => {
        if (!cancelled) {
          task();
        }
      },
      { timeout: timeoutMs }
    );
    return () => {
      cancelled = true;
      if (typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(handle);
      }
    };
  }

  const timer = globalThis.setTimeout(task, fallbackDelayMs);
  return () => {
    globalThis.clearTimeout(timer);
  };
}
