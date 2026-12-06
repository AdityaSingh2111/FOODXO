// src/features/auth/auth-errors.ts
// Re-exports shared client-safe auth error mappers for feature components.

export {
  extractAuthCooldownSeconds,
  isAuthCaptchaError,
  isAuthRateLimitError,
  isEmailNotConfirmedError,
  isLeakedPasswordError,
  mapAuthCallbackErrorMessage,
  mapAuthErrorMessage,
  readAuthErrorShape,
} from "@/lib/auth/auth-errors";
export type { AuthErrorFlow, AuthErrorShape } from "@/lib/auth/auth-errors";
