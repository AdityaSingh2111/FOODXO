// src/components/ui/skeleton.tsx
// Layout-matched loading placeholder preventing Cumulative Layout Shift (CLS).
import { cn } from "@/lib/utils/cn";

export type SkeletonProps = React.ComponentProps<"div">;

/**
 * Accessible decorative loading placeholder respecting `prefers-reduced-motion`.
 */
export function Skeleton({ className, ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "animate-pulse rounded-[var(--radius-md)] bg-[var(--skeleton-bg)] motion-reduce:animate-none",
        className
      )}
      {...props}
    />
  );
}
