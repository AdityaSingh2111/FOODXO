// src/features/policies/privacy-policy-view.tsx
// Plain-English Privacy Policy explaining data collection, location cookies, security, DPDP tools, and Grievance Officer contact.
import { Lock } from "lucide-react";
import Link from "next/link";

import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { DEVICE_LOCATION_COOKIE_NAME } from "@/lib/location/location-cookie";
import { VEG_MODE_COOKIE_NAME } from "@/lib/preferences/veg-mode-cookie";

import { PolicyPageLayout, PolicySectionCard } from "./policy-layout";

/** Accessible Privacy Policy content driven by `brandConfig` and centralised storage/route constants. */
export function PrivacyPolicyView() {
  const { supportEmail, grievanceOfficerTitle, grievanceLocation, grievanceResponseSla } =
    brandConfig.contact;

  return (
    <PolicyPageLayout
      activePolicy="privacy-policy"
      badgeLabel={`${brandConfig.name} Privacy`}
      headingId="privacy-policy-heading"
      title="Privacy Policy"
      summary={`How ${brandConfig.name} collects, uses, and protects your account, delivery address, location, wallet, and payment verification information.`}
      icon={<Lock aria-hidden="true" className="size-3.5" />}
    >
      <PolicySectionCard title="1. Information We Collect">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="text-text-primary">Account &amp; sign-in details:</strong> Your full
            name, email address, and optional phone number when you create an account or sign in. If
            you choose <strong>Continue with Google</strong>, we receive your basic Google identity
            profile (name and email) solely to authenticate your session.
          </li>
          <li>
            <strong className="text-text-primary">Saved delivery addresses:</strong> Recipient name,
            phone number, street address lines, landmark, 6-digit PIN code, and service locality
            used to deliver single-meal orders and tiffin subscriptions.
          </li>
          <li>
            <strong className="text-text-primary">
              Orders, tiffins, wallet &amp; payment references:
            </strong>{" "}
            Ordered dishes, meal slot preferences, skip schedules, {brandConfig.name} Credits wallet
            and referral records, refund notes, Razorpay payment/order identifiers, and any 12-digit
            UPI UTR reference submitted during manual UPI fallback. We never collect or store bank
            passwords, UPI PINs, or raw card numbers.
          </li>
          <li>
            <strong className="text-text-primary">Home Chef partner compliance records:</strong>{" "}
            Applicants applying to cook on {brandConfig.name} provide kitchen location details,
            14-digit FSSAI numbers, FSSAI certificates, government ID proof, and kitchen photos for
            administrator KYC verification.
          </li>
        </ul>
      </PolicySectionCard>

      <PolicySectionCard title="2. Location, Cookies, Push &amp; Browser Storage">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="text-text-primary">Essential authentication cookies:</strong>{" "}
            Required session cookies keep you signed in securely and enforce multi-factor
            authentication (<code className="text-text-primary">aal2</code>) on administrative
            portals.
          </li>
          <li>
            <strong className="text-text-primary">Area &amp; dietary preference storage:</strong>{" "}
            Your selected neighbourhood (
            <code className="text-text-primary">{DEVICE_LOCATION_COOKIE_NAME}</code>) and Pure Veg
            filter (<code className="text-text-primary">{VEG_MODE_COOKIE_NAME}</code>) are saved in
            first-party cookies and browser storage so discovery pages match your preferences.
          </li>
          <li>
            <strong className="text-text-primary">Optional location lookup:</strong> Only when you
            request area detection or search a PIN code/landmark are coordinates or search terms
            sent through our geocoding proxy (backed by OpenStreetMap Nominatim) to display nearby
            kitchens.
          </li>
          <li>
            <strong className="text-text-primary">
              Cart draft, push alerts &amp; offline shell:
            </strong>{" "}
            Active meal cart items stay in browser{" "}
            <code className="text-text-primary">sessionStorage</code>. If you opt in to browser Web
            Push notifications in{" "}
            <Link href={routes.customer.settings} className="text-text-link font-medium underline">
              Settings
            </Link>
            , your push subscription endpoint is stored solely for order and kitchen alerts. Our
            Progressive Web App caches only static brand/splash assets and the{" "}
            <code className="text-text-primary">/offline</code> fallback — never checkout, order, or
            account data.
          </li>
        </ul>
      </PolicySectionCard>

      <PolicySectionCard title="3. How We Use &amp; Share Information">
        <p>
          We use your data strictly to operate {brandConfig.name}: routing orders and daily tiffin
          schedules to the fulfilling partner kitchen (sharing only required recipient delivery
          details), processing payments and refunds via Razorpay Standard Checkout, Manual UPI
          verification, or {brandConfig.name} Credits Wallet, maintaining immutable financial and
          security audit logs, and sending transactional order or operational updates.
        </p>
        <p>
          We do <strong>not</strong> sell your personal information or embed third-party advertising
          trackers.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="4. Security Controls &amp; Your Choices (DPDP)">
        <p>
          Database tables enforce Row Level Security (RLS) so customers, partner chefs, and
          administrators access only records authorised for their role. Chef KYC and FSSAI documents
          pass through authenticated private server relays that strip EXIF/GPS metadata without
          public URLs.
        </p>
        <p>
          You can update or delete saved delivery addresses anytime, manage notification preferences
          and self-serve DPDP data export or account deletion in{" "}
          <Link href={routes.customer.settings} className="text-text-link font-medium underline">
            Settings
          </Link>{" "}
          (statutory financial/audit records remain retained where required by law), clear location
          or Pure Veg preferences from the header, or sign out to invalidate your refresh session
          (short-lived access tokens expire within 15 minutes).
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Link
            href={routes.customer.settings}
            className="border-border-subtle bg-bg text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center rounded-[var(--badge-radius)] border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Privacy &amp; Data Settings
          </Link>
          <Link
            href={routes.customer.addresses}
            className="border-border-subtle bg-bg text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center rounded-[var(--badge-radius)] border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Manage Saved Addresses
          </Link>
          <Link
            href={routes.public.support}
            className="border-border-subtle bg-bg text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center rounded-[var(--badge-radius)] border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Contact Help &amp; Support
          </Link>
        </div>
      </PolicySectionCard>

      <PolicySectionCard title={`5. ${grievanceOfficerTitle}`}>
        <p>
          For access, correction, data export, account deletion, or DPDP Act / Consumer Protection
          grievances, contact the{" "}
          <strong>
            {brandConfig.name} {grievanceOfficerTitle}
          </strong>
          :
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-text-primary">Email:</strong>{" "}
            <a href={`mailto:${supportEmail}`} className="text-text-link font-medium underline">
              {supportEmail}
            </a>
          </li>
          <li>
            <strong className="text-text-primary">Response SLA:</strong> {grievanceResponseSla}
          </li>
          <li>
            <strong className="text-text-primary">Operating Location:</strong> {grievanceLocation}
          </li>
        </ul>
      </PolicySectionCard>
    </PolicyPageLayout>
  );
}
