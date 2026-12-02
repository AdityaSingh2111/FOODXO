// src/components/ui/accordion.tsx
// Accessible zero-dependency disclosure accordion primitive enforcing 44px touch targets.
"use client";

import { ChevronDown } from "lucide-react";
import { createContext, useContext, useId, useState } from "react";

import { useDisclosurePresence } from "@/lib/ui/use-disclosure-presence";
import { cn } from "@/lib/utils/cn";

interface AccordionContextValue {
  readonly openValues: readonly string[];
  readonly toggleValue: (value: string) => void;
}

interface AccordionItemContextValue {
  readonly value: string;
  readonly isOpen: boolean;
  readonly triggerId: string;
  readonly panelId: string;
}

const AccordionContext = createContext<AccordionContextValue | null>(null);
const AccordionItemContext = createContext<AccordionItemContextValue | null>(null);

export interface AccordionProps extends React.ComponentProps<"div"> {
  /** Whether a single item or multiple items may remain expanded simultaneously. */
  type?: "single" | "multiple" | undefined;
  /** Default expanded item value (`single`) or list of values (`multiple`). */
  defaultValue?: string | readonly string[] | undefined;
}

/**
 * Accessible disclosure accordion supporting single or multiple open panels.
 */
export function Accordion({
  type = "single",
  defaultValue,
  className,
  children,
  ...props
}: AccordionProps) {
  const initialValues: readonly string[] =
    typeof defaultValue === "string"
      ? [defaultValue]
      : defaultValue
        ? Array.from(defaultValue)
        : [];
  const [openValues, setOpenValues] = useState<readonly string[]>(initialValues);

  function toggleValue(value: string) {
    setOpenValues((prev) => {
      const exists = prev.includes(value);
      if (type === "single") {
        return exists ? [] : [value];
      }
      return exists ? prev.filter((item) => item !== value) : [...prev, value];
    });
  }

  return (
    <AccordionContext.Provider value={{ openValues, toggleValue }}>
      <div
        className={cn(
          "border-border-subtle divide-border-subtle divide-y rounded-[var(--card-radius)] border bg-[var(--card-bg)]",
          className
        )}
        {...props}
      >
        {children}
      </div>
    </AccordionContext.Provider>
  );
}

export interface AccordionItemProps extends React.ComponentProps<"div"> {
  /** Unique identifier controlling expanded state for this item. */
  value: string;
}

/**
 * Individual accordion panel item associating its trigger button and content region.
 */
export function AccordionItem({ value, className, children, ...props }: AccordionItemProps) {
  const ctx = useContext(AccordionContext);
  const itemUid = useId();
  const isOpen = ctx?.openValues.includes(value) ?? false;
  const triggerId = `${itemUid}-trigger`;
  const panelId = `${itemUid}-panel`;

  return (
    <AccordionItemContext.Provider value={{ value, isOpen, triggerId, panelId }}>
      <div
        data-state={isOpen ? "open" : "closed"}
        className={cn("px-4 sm:px-5", className)}
        {...props}
      >
        {children}
      </div>
    </AccordionItemContext.Provider>
  );
}

/**
 * Interactive 44px+ disclosure trigger header with animated state chevron.
 */
export function AccordionTrigger({
  className,
  children,
  onClick,
  ...props
}: React.ComponentProps<"button">) {
  const ctx = useContext(AccordionContext);
  const itemCtx = useContext(AccordionItemContext);
  const fallbackTriggerId = useId();

  const isOpen = itemCtx?.isOpen ?? false;
  const triggerId = itemCtx?.triggerId ?? fallbackTriggerId;

  return (
    <h3 className="m-0">
      <button
        id={triggerId}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? itemCtx?.panelId : undefined}
        onClick={(event) => {
          if (itemCtx) {
            ctx?.toggleValue(itemCtx.value);
          }
          onClick?.(event);
        }}
        className={cn(
          "font-display text-text-primary focus-visible:outline-focus-ring flex min-h-[var(--btn-height-md)] w-full items-center justify-between gap-3 py-3 text-left text-sm font-semibold sm:text-base",
          "hover:text-primary transition-colors duration-[var(--duration-fast)]",
          "focus-visible:outline-2 focus-visible:outline-offset-2",
          className
        )}
        {...props}
      >
        <span>{children}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "text-text-secondary size-4 shrink-0 transition-transform duration-[var(--duration-fast)] motion-reduce:transition-none",
            isOpen && "rotate-180"
          )}
        />
      </button>
    </h3>
  );
}

/**
 * Collapsible accordion panel body with height/fade keyframe enter and exit choreography.
 */
export function AccordionContent({ className, children, ...props }: React.ComponentProps<"div">) {
  const itemCtx = useContext(AccordionItemContext);
  const isOpen = itemCtx?.isOpen ?? false;
  const presence = useDisclosurePresence(isOpen, 200);

  if (!presence.shouldRender) {
    return null;
  }

  return (
    <div
      id={itemCtx?.panelId}
      role="region"
      aria-labelledby={itemCtx?.triggerId}
      data-state={presence.stateAttr}
      aria-hidden={!isOpen || undefined}
      inert={!isOpen ? true : undefined}
      onAnimationEnd={presence.onAnimationEnd}
      className={cn(
        "accordion-content-motion text-text-secondary text-sm leading-relaxed",
        className
      )}
      {...props}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="pb-4">{children}</div>
      </div>
    </div>
  );
}
