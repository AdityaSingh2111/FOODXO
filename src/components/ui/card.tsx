// src/components/ui/card.tsx
// Composable surface container primitive with subtle 1px border and consistent spacing.
import { cn } from "@/lib/utils/cn";

export type CardProps = React.ComponentProps<"div">;
export type CardHeaderProps = React.ComponentProps<"div">;
export type CardTitleProps = React.ComponentProps<"h3">;
export type CardDescriptionProps = React.ComponentProps<"p">;
export type CardContentProps = React.ComponentProps<"div">;
export type CardFooterProps = React.ComponentProps<"div">;

/**
 * Primary surface container for meal cards, kitchen summaries, and order tickets.
 */
export function Card({ className, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "text-text-primary rounded-[var(--card-radius)] border border-[var(--card-border)] bg-[var(--card-bg)] shadow-[var(--card-shadow)]",
        className
      )}
      {...props}
    />
  );
}

/**
 * Top section of a `Card` holding title, description, and optional metadata.
 */
export function CardHeader({ className, ...props }: CardHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-1.5 p-[var(--card-padding)]", className)} {...props} />
  );
}

/**
 * Display heading inside `CardHeader` using `Plus Jakarta Sans`.
 */
export function CardTitle({ className, ...props }: CardTitleProps) {
  return (
    <h3
      className={cn(
        "font-display text-text-primary text-lg leading-snug font-semibold tracking-tight",
        className
      )}
      {...props}
    />
  );
}

/**
 * Supporting secondary copy inside `CardHeader`.
 */
export function CardDescription({ className, ...props }: CardDescriptionProps) {
  return <p className={cn("text-text-secondary text-sm", className)} {...props} />;
}

/**
 * Main body area inside a `Card`.
 */
export function CardContent({ className, ...props }: CardContentProps) {
  return (
    <div
      className={cn("px-[var(--card-padding)] pb-[var(--card-padding)]", className)}
      {...props}
    />
  );
}

/**
 * Footer action bar inside a `Card`.
 */
export function CardFooter({ className, ...props }: CardFooterProps) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 px-[var(--card-padding)] pb-[var(--card-padding)]",
        className
      )}
      {...props}
    />
  );
}
