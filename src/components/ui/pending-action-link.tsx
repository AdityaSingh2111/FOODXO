// src/components/ui/pending-action-link.tsx
// Action link wrapper combining Next.js useLinkStatus() instant spinner with pending click-lock state.
"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { LinkPendingSpinner, useSafeLinkStatus } from "./link-pending-indicator";

import type { ComponentPropsWithoutRef, ReactNode, RefObject } from "react";

export type PendingActionLinkProps = ComponentPropsWithoutRef<typeof Link> & {
  readonly spinnerPlacement?: "end" | "replace" | undefined;
};

interface PendingBodyProps {
  readonly anchorRef: RefObject<HTMLAnchorElement | null>;
  readonly className?: string | undefined;
  readonly children: ReactNode;
  readonly spinnerPlacement: "end" | "replace";
}

function PendingLinkBody({ anchorRef, className, children, spinnerPlacement }: PendingBodyProps) {
  const { pending } = useSafeLinkStatus();

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    if (pending) anchor.setAttribute("aria-busy", "true");
    else anchor.removeAttribute("aria-busy");
    anchor.classList.toggle("opacity-80", pending);
    anchor.classList.toggle("pointer-events-none", pending);
  }, [anchorRef, className, pending]);

  if (spinnerPlacement === "replace") {
    return pending ? <LinkPendingSpinner instant /> : <>{children}</>;
  }
  return (
    <>
      {children}
      <LinkPendingSpinner instant />
    </>
  );
}

/** Link wrapper adding instant spinner, `aria-busy="true"`, `opacity-80`, and `pointer-events-none` while pending. */
export function PendingActionLink({
  children,
  className,
  onClick,
  spinnerPlacement = "end",
  ...props
}: PendingActionLinkProps) {
  const anchorRef = useRef<HTMLAnchorElement | null>(null);

  return (
    <Link
      {...props}
      ref={anchorRef}
      className={className}
      onClick={(event) => {
        if (anchorRef.current?.getAttribute("aria-busy") === "true") {
          event.preventDefault();
          event.stopPropagation();
        } else {
          onClick?.(event);
        }
      }}
    >
      <PendingLinkBody
        anchorRef={anchorRef}
        className={className}
        spinnerPlacement={spinnerPlacement}
      >
        {children}
      </PendingLinkBody>
    </Link>
  );
}
