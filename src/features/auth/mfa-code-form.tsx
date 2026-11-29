// src/features/auth/mfa-code-form.tsx
// Accessible 6-digit TOTP authenticator verification input and submit form.
"use client";

import { Button, Input } from "@/components/ui";

export interface MfaCodeFormProps {
  readonly code: string;
  readonly codeError: string | null;
  readonly isVerifying: boolean;
  readonly isDisabled: boolean;
  readonly isEnrollmentView: boolean;
  readonly onCodeChange: (nextCode: string) => void;
  readonly onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}

/**
 * Renders the 6-digit numeric TOTP input with validation feedback and submit button.
 */
export function MfaCodeForm({
  code,
  codeError,
  isVerifying,
  isDisabled,
  isEnrollmentView,
  onCodeChange,
  onSubmit,
}: MfaCodeFormProps) {
  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="mfa-totp-code" className="text-text-primary block text-sm font-medium">
          6-digit authenticator code
        </label>
        <Input
          id="mfa-totp-code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(event) => {
            onCodeChange(event.target.value.replace(/\D/g, "").slice(0, 6));
          }}
          error={Boolean(codeError)}
          aria-describedby={codeError ? "mfa-totp-code-error" : undefined}
          placeholder="123456"
          className="tabular-nums-currency tracking-widest"
        />
        {codeError ? (
          <p id="mfa-totp-code-error" role="alert" className="text-error text-xs font-medium">
            {codeError}
          </p>
        ) : null}
      </div>

      <Button
        type="submit"
        size="lg"
        isLoading={isVerifying}
        disabled={isDisabled}
        className="w-full"
      >
        {isVerifying
          ? "Verifying..."
          : isEnrollmentView
            ? "Activate & verify"
            : "Verify & continue"}
      </Button>
    </form>
  );
}
