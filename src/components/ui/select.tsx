// src/components/ui/select.tsx
// Accessible dropdown select primitive backed by @radix-ui/react-select.
// Enforces 44px minimum touch height on triggers/items and supports aria-invalid error states.
"use client";

import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";

import { cn } from "@/lib/utils/cn";

export const Select = SelectPrimitive.Root;
export const SelectGroup = SelectPrimitive.Group;
export const SelectValue = SelectPrimitive.Value;

export interface SelectTriggerProps extends React.ComponentProps<typeof SelectPrimitive.Trigger> {
  /** Applies error border styling and sets `aria-invalid="true"`. */
  error?: boolean | undefined;
}

/**
 * Accessible select trigger button meeting 44px mobile touch height and WCAG AA contrast.
 */
export function SelectTrigger({ className, children, error, ...props }: SelectTriggerProps) {
  const isInvalid =
    Boolean(error) || props["aria-invalid"] === true || props["aria-invalid"] === "true";

  return (
    <SelectPrimitive.Trigger
      aria-invalid={isInvalid ? true : undefined}
      className={cn(
        "text-text-primary flex min-h-[var(--input-height)] w-full items-center justify-between gap-2 rounded-[var(--input-radius)] border bg-[var(--input-bg)] px-3 py-2 font-sans text-base sm:text-sm",
        "data-[placeholder]:text-text-tertiary",
        "transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
        "focus-visible:outline-2 focus-visible:outline-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "[&>span]:line-clamp-1",
        isInvalid
          ? "focus-visible:outline-error border-[var(--input-border-error)]"
          : "focus-visible:outline-focus-ring border-[var(--input-border)]",
        className
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown className="text-text-secondary size-4 shrink-0" aria-hidden="true" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

/**
 * Portaled dropdown menu surface positioned above overlays and modals.
 */
export function SelectContent({
  className,
  children,
  position = "popper",
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position={position}
        className={cn(
          // Use z-tooltip layer so Select popups remain clickable when opened inside modals/sheets.
          "border-border-subtle bg-surface-overlay text-text-primary relative z-[var(--z-tooltip)] max-h-80 min-w-[8rem] overflow-hidden rounded-[var(--card-radius)] border shadow-md",
          position === "popper" &&
            "data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1",
          className
        )}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton className="text-text-secondary flex cursor-default items-center justify-center py-1">
          <ChevronUp className="size-4" aria-hidden="true" />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport
          className={cn(
            "p-1",
            position === "popper" &&
              "h-[var(--radix-select-trigger-height)] w-full min-w-[var(--radix-select-trigger-width)]"
          )}
        >
          {children}
        </SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="text-text-secondary flex cursor-default items-center justify-center py-1">
          <ChevronDown className="size-4" aria-hidden="true" />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

/**
 * Group heading label inside `SelectContent`.
 */
export function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      className={cn("text-text-secondary px-2 py-1.5 font-sans text-xs font-semibold", className)}
      {...props}
    />
  );
}

/**
 * Selectable option item with 44px mobile touch height and active check indicator.
 */
export function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        "text-text-primary relative flex min-h-[var(--btn-height-md)] w-full cursor-pointer items-center rounded-[var(--radius-sm)] py-2 pr-3 pl-8 font-sans text-sm outline-none select-none",
        "focus:bg-surface-muted focus:text-text-primary",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        className
      )}
      {...props}
    >
      <span className="absolute left-2.5 flex size-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Check className="text-primary size-4" aria-hidden="true" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}

/**
 * Subtle visual divider between `SelectGroup` sections.
 */
export function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      className={cn("bg-border-subtle -mx-1 my-1 h-px", className)}
      {...props}
    />
  );
}
