// src/features/info/contact-view.tsx
// Direct Contact Us view reading channels, operating address, and grievance details from brandConfig.
import {
  Building2,
  ChefHat,
  ChevronRight,
  Clock,
  LifeBuoy,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldAlert,
  Users,
} from "lucide-react";
import Link from "next/link";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";

/** Public `/contact` editorial view routing order issues to `/support` and surfacing direct channels. */
export function ContactView() {
  const { supportEmail, supportPhone, whatsappUrl, supportHours, supportLabel } =
    brandConfig.communications;
  const resolvedEmail = supportEmail ?? brandConfig.contact.supportEmail;
  const telHref = supportPhone ? `tel:${supportPhone.replace(/[^\d+]/g, "")}` : null;
  const { grievanceOfficerTitle, grievanceLocation, grievanceResponseSla } = brandConfig.contact;
  const legalEntityName = brandConfig.contact.legalEntityName;
  const registeredAddress = brandConfig.contact.registeredAddress;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 sm:space-y-7">
      <nav
        aria-label="Breadcrumb"
        className="text-text-secondary flex flex-wrap items-center gap-1 text-sm"
      >
        <Link
          href={routes.public.home}
          className="hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center px-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Home
        </Link>
        <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="text-text-primary px-1 font-semibold">Contact Us</span>
      </nav>

      <header
        aria-labelledby="contact-page-heading"
        className="border-border-subtle from-primary-subtle via-surface to-bg space-y-2.5 rounded-[var(--card-radius)] border bg-gradient-to-br p-5 sm:space-y-3 sm:p-7"
      >
        <Badge variant="accent" className="gap-1.5">
          <Mail aria-hidden="true" className="size-3.5" />
          <span>{supportLabel}</span>
        </Badge>

        <h1
          id="contact-page-heading"
          className="font-display text-text-primary text-2xl leading-tight font-extrabold tracking-tight sm:text-3xl"
        >
          Contact {brandConfig.name}
        </h1>

        <p className="text-text-secondary max-w-2xl text-sm leading-relaxed sm:text-base">
          Reach our team for general questions, home chef partnerships, bulk tiffin inquiries, or
          official grievance redressal.
        </p>
      </header>

      <aside
        aria-label="Active order support triage"
        className="border-border-subtle bg-surface flex flex-col gap-3 rounded-[var(--card-radius)] border p-4 shadow-[var(--shadow-sm)] sm:flex-row sm:items-center sm:justify-between sm:p-5"
      >
        <div className="flex items-start gap-3">
          <div className="bg-primary-subtle text-primary mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]">
            <LifeBuoy aria-hidden="true" className="size-5" />
          </div>
          <div className="space-y-1">
            <p className="font-display text-text-primary text-sm font-bold sm:text-base">
              Need help with an active order, UTR, tiffin skip, or refund?
            </p>
            <p className="text-text-secondary text-sm leading-relaxed">
              Use our Help &amp; Support Hub for instant FAQs and the authenticated order dispute
              desk.
            </p>
          </div>
        </div>
        <Button asChild variant="primary" size="md" className="shrink-0">
          <Link href={routes.public.support}>Go to Help &amp; Support</Link>
        </Button>
      </aside>

      <section aria-labelledby="direct-channels-heading">
        <Card className="bg-surface">
          <CardHeader className="space-y-2 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="direct-channels-heading"
                className="font-display text-text-primary text-lg font-bold tracking-tight sm:text-xl"
              >
                Direct Channels
              </h2>
              <Badge variant="neutral" className="gap-1.5">
                <Clock aria-hidden="true" className="size-3.5" />
                <span>{supportHours}</span>
              </Badge>
            </div>
            <CardDescription className="text-sm">
              Connect with {supportLabel} during service hours ({supportHours}).
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="primary" size="md">
                <a href={`mailto:${resolvedEmail}`}>
                  <Mail aria-hidden="true" className="size-4" />
                  <span>Email {resolvedEmail}</span>
                </a>
              </Button>

              {whatsappUrl ? (
                <Button asChild variant="outline" size="md">
                  <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                    <MessageCircle aria-hidden="true" className="size-4" />
                    <span>WhatsApp Support</span>
                  </a>
                </Button>
              ) : null}

              {telHref && supportPhone ? (
                <Button asChild variant="outline" size="md">
                  <a href={telHref}>
                    <Phone aria-hidden="true" className="size-4" />
                    <span>Call {supportPhone}</span>
                  </a>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="bg-surface">
          <CardHeader className="space-y-1.5 p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Building2 aria-hidden="true" className="text-primary size-4 shrink-0" />
              <h2 className="font-display text-text-primary text-lg font-bold tracking-tight">
                Operating &amp; Legal Identity
              </h2>
            </div>
          </CardHeader>
          <CardContent className="text-text-secondary space-y-2.5 p-5 pt-0 text-sm leading-relaxed sm:p-6 sm:pt-0">
            {legalEntityName ? (
              <p>
                <strong className="text-text-primary">Legal Entity:</strong> {legalEntityName}
              </p>
            ) : null}
            <p className="flex items-start gap-2">
              <MapPin aria-hidden="true" className="text-primary mt-0.5 size-4 shrink-0" />
              <span>
                <strong className="text-text-primary">Operating Location:</strong>{" "}
                {registeredAddress ?? grievanceLocation}
              </span>
            </p>
            <p>
              <strong className="text-text-primary">Support Email:</strong>{" "}
              <a href={`mailto:${resolvedEmail}`} className="text-text-link font-medium underline">
                {resolvedEmail}
              </a>
            </p>
          </CardContent>
        </Card>

        <Card className="bg-surface">
          <CardHeader className="space-y-1.5 p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <ShieldAlert aria-hidden="true" className="text-primary size-4 shrink-0" />
              <h2 className="font-display text-text-primary text-lg font-bold tracking-tight">
                {grievanceOfficerTitle}
              </h2>
            </div>
          </CardHeader>
          <CardContent className="text-text-secondary space-y-2.5 p-5 pt-0 text-sm leading-relaxed sm:p-6 sm:pt-0">
            <p>
              For DPDP Act data requests, food-safety escalations, or consumer protection
              grievances:
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong className="text-text-primary">Email:</strong>{" "}
                <a
                  href={`mailto:${resolvedEmail}?subject=Grievance%20Escalation`}
                  className="text-text-link font-medium underline"
                >
                  {resolvedEmail}
                </a>
              </li>
              <li>
                <strong className="text-text-primary">Response SLA:</strong> {grievanceResponseSla}
              </li>
              <li>
                <strong className="text-text-primary">Jurisdiction:</strong> {grievanceLocation}
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="inquiry-pathways-heading" className="space-y-3 sm:space-y-4">
        <h2
          id="inquiry-pathways-heading"
          className="font-display text-text-primary text-lg font-bold tracking-tight sm:text-xl"
        >
          Inquiry Pathways
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="flex flex-col justify-between">
            <CardHeader className="space-y-2 p-5">
              <div className="bg-primary-subtle text-primary inline-flex size-10 items-center justify-center rounded-[var(--radius-md)]">
                <ChefHat aria-hidden="true" className="size-5" />
              </div>
              <CardTitle className="text-base">Home Chef Onboarding</CardTitle>
              <CardDescription className="text-sm leading-relaxed">
                Ready to cook homemade meals or daily tiffins from your kitchen? Submit your
                14-digit FSSAI registration online.
              </CardDescription>
            </CardHeader>
            <CardFooter className="flex-wrap gap-2 px-5 pt-1 pb-5">
              <Button asChild variant="primary" size="md">
                <Link href={routes.public.partnerApply}>Apply as Home Chef</Link>
              </Button>
              <Button asChild variant="outline" size="md">
                <Link href={routes.public.partner}>Partner Overview</Link>
              </Button>
            </CardFooter>
          </Card>

          <Card className="flex flex-col justify-between">
            <CardHeader className="space-y-2 p-5">
              <div className="bg-primary-subtle text-primary inline-flex size-10 items-center justify-center rounded-[var(--radius-md)]">
                <Users aria-hidden="true" className="size-5" />
              </div>
              <CardTitle className="text-base">Bulk Tiffins, Press &amp; Partnerships</CardTitle>
              <CardDescription className="text-sm leading-relaxed">
                Planning recurring office lunches, hostel/PG meals, or community partnerships? Write
                to our team directly.
              </CardDescription>
            </CardHeader>
            <CardFooter className="flex-wrap gap-2 px-5 pt-1 pb-5">
              <Button asChild variant="outline" size="md">
                <a
                  href={`mailto:${resolvedEmail}?subject=${encodeURIComponent(`${brandConfig.name} Inquiry`)}`}
                >
                  Email Partnerships Team
                </a>
              </Button>
            </CardFooter>
          </Card>
        </div>
      </section>
    </div>
  );
}
