// src/features/partner/partner-kyc-consent.tsx
// Accessible opt-in consent checkbox for publishing approved kitchen workspace photos.
"use client";

export interface PartnerKycPublishConsentProps {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

/** Opt-in checkbox controlling whether the uploaded kitchen workspace photo publishes upon approval. */
export function PartnerKycPublishConsent({ checked, onChange }: PartnerKycPublishConsentProps) {
  return (
    <label
      htmlFor="kyc-publish-kitchen-photo"
      className="border-border-subtle bg-surface-subtle hover:border-border-strong flex min-h-[var(--control-hit-size)] cursor-pointer items-start gap-3 rounded-[var(--radius-md)] border p-3.5 text-sm transition-colors"
    >
      <input
        id="kyc-publish-kitchen-photo"
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="accent-brand mt-0.5 size-4 shrink-0 cursor-pointer"
      />
      <span className="space-y-0.5">
        <span className="text-text-primary block font-medium">
          Show my kitchen workspace photo on my storefront once approved
        </span>
        <span className="text-text-secondary block text-xs">
          FSSAI &amp; Government ID stay strictly private. You can replace this photo anytime from
          your Chef dashboard.
        </span>
      </span>
    </label>
  );
}
