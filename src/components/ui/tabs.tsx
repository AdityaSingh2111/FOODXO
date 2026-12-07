// src/components/ui/tabs.tsx
// Accessible tabbed interface primitive backed by @radix-ui/react-tabs.
"use client";

import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils/cn";

export const Tabs = TabsPrimitive.Root;

/**
 * Horizontal tab container surface (`TabsList`).
 */
export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        "border-border-subtle bg-surface text-text-secondary inline-flex w-full max-w-full flex-wrap items-center gap-1 rounded-[var(--radius-lg)] border p-1",
        className
      )}
      {...props}
    />
  );
}

/**
 * Interactive tab trigger button meeting 44px mobile touch height with clear active surface.
 */
export function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "inline-flex min-h-[var(--btn-height-md)] flex-1 items-center justify-center gap-2 rounded-[var(--radius-md)] px-3 py-2 font-sans text-sm font-medium whitespace-nowrap",
        "transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
        "text-text-secondary hover:text-text-primary",
        "data-[state=active]:border-border-subtle data-[state=active]:bg-bg data-[state=active]:text-text-primary data-[state=active]:border data-[state=active]:shadow-xs",
        "focus-visible:outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2",
        "disabled:pointer-events-none disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

/**
 * Tab panel container for active tab content.
 */
export function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn(
        "focus-visible:outline-focus-ring mt-3 focus-visible:outline-2 focus-visible:outline-offset-2 data-[state=inactive]:hidden",
        className
      )}
      {...props}
    />
  );
}
