// src/features/auth/password-input.tsx
// Reusable accessible password field with 44px visibility toggle button.
"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

export interface PasswordInputProps extends Omit<React.ComponentProps<"input">, "type"> {
  /** Surfaces validation error outline and `aria-invalid`. */
  readonly error?: boolean | undefined;
}

/**
 * Password input paired with an inline 44px show/hide visibility toggle control.
 */
export function PasswordInput({ className, error, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        type={visible ? "text" : "password"}
        error={error}
        className={cn("pr-12", className)}
        {...props}
      />
      <button
        type="button"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        onClick={() => setVisible((prev) => !prev)}
        className="text-text-secondary hover:text-text-primary focus-visible:outline-focus-ring absolute inset-y-0 right-0 inline-flex min-w-[var(--control-hit-size)] items-center justify-center rounded-r-[var(--input-radius)] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {visible ? (
          <EyeOff aria-hidden="true" className="size-4" />
        ) : (
          <Eye aria-hidden="true" className="size-4" />
        )}
      </button>
    </div>
  );
}
