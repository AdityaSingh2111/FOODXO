// src/lib/domain/fssai.ts
// Pure structural validator for Indian 14-digit FSSAI registration and license numbers.
// Note: Structural validation filters dummy patterns; active license status requires FoSCoS check.

export interface FssaiValidationResult {
  readonly valid: boolean;
  readonly reason?: string;
}

/**
 * Validates the 14-digit FSSAI structure: license type (`1` License / `2` Registration),
 * state/UT code (`00` valid for Central License `100...`; `01..38` for state/registration),
 * initial issue year (`06`..current UTC 2-digit year), and non-zero serial suffix.
 */
export function validateFssaiStructure(raw: string, now: Date = new Date()): FssaiValidationResult {
  const digits = raw.trim();
  if (!/^\d{14}$/.test(digits)) {
    return { valid: false, reason: "Enter a valid 14-digit FSSAI registration number." };
  }

  if (/^(\d)\1{13}$/.test(digits)) {
    return {
      valid: false,
      reason: "Enter a genuine 14-digit FSSAI registration or license number.",
    };
  }

  const licenseType = digits[0];
  if (licenseType !== "1" && licenseType !== "2") {
    return {
      valid: false,
      reason: "FSSAI number must begin with 1 (License) or 2 (Basic Registration).",
    };
  }

  const stateCode = Number(digits.slice(1, 3));
  if (licenseType === "2" && (stateCode < 1 || stateCode > 38)) {
    return {
      valid: false,
      reason: "FSSAI registration state code must be between 01 and 38.",
    };
  }
  if (licenseType === "1" && stateCode > 38) {
    return {
      valid: false,
      reason: "FSSAI license state code must be between 00 and 38.",
    };
  }

  const issueYearTwoDigit = Number(digits.slice(3, 5));
  const currentYearTwoDigit = now.getUTCFullYear() % 100;
  // FSSAI framework enacted 2006 (`06`); reject impossible pre-2006 or future issue years.
  if (issueYearTwoDigit < 6 || issueYearTwoDigit > currentYearTwoDigit) {
    return {
      valid: false,
      reason: "FSSAI issue year digits (4–5) fall outside the valid 2006–present range.",
    };
  }

  if (digits.slice(8) === "000000") {
    return {
      valid: false,
      reason: "FSSAI serial digits cannot be all zeroes.",
    };
  }

  return { valid: true };
}
