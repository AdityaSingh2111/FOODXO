// src/components/ui/submit-button.tsx
// Accessible form submit button automatically synced with React DOM useFormStatus() pending state.
"use client";

import { useFormStatus } from "react-dom";

import { Button } from "./button";

import type { ButtonProps } from "./button";

export interface SubmitButtonProps extends ButtonProps {
  /** Optional text displayed beside the spinner while the enclosing `<form>` submits. */
  pendingLabel?: string | undefined;
}

/**
 * Form submit button wrapper around `Button` that locks automatically while the parent
 * `<form action={...}>` is pending via `react-dom` `useFormStatus()`.
 */
export function SubmitButton({
  pendingLabel,
  loading = false,
  isLoading = false,
  loadingText,
  disabled = false,
  type: _ignoredType,
  ...props
}: SubmitButtonProps) {
  const { pending } = useFormStatus();
  const isPending = Boolean(isLoading || loading || pending);

  return (
    <Button
      type="submit"
      loading={isPending}
      disabled={Boolean(disabled || pending)}
      loadingText={pendingLabel ?? loadingText}
      {...props}
    />
  );
}
