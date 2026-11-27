// src/lib/utils/cn.ts
// Merges conditional CSS class strings and deduplicates conflicting Tailwind utilities.
// Client-safe utility shared across UI primitives and feature components.
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

import type { ClassValue } from "clsx";

/**
 * Combines conditional class names via `clsx` and resolves Tailwind utility conflicts via `tailwind-merge`.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
