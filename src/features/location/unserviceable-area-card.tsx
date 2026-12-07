// src/features/location/unserviceable-area-card.tsx
// Waitlist demand-capture card rendered when zero verified kitchens serve the visitor's location.
"use client";

import { BellRing, CheckCircle2, MapPinOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { routes } from "@/config/routes";
import { clearDeviceLocation } from "@/lib/location/device-location";
import { buildWaitlistAreaKey } from "@/lib/location/location-cookie";
import { submitLocationWaitlistAction } from "@/server/actions/location.actions";

export interface UnserviceableAreaCardProps {
  /** Latitude of the visitor's GPS or pinned location. */
  readonly latitude: number;
  /** Longitude of the visitor's GPS or pinned location. */
  readonly longitude: number;
  /** Human-readable neighbourhood or area label. */
  readonly areaLabel: string;
  /** Optional postal/PIN code from geocoding. */
  readonly postalCode?: string | null | undefined;
  /** Pre-filled signed-in user email if authenticated. */
  readonly userEmail?: string | null | undefined;
  /** Whether the signed-in account already requested kitchens for this area. */
  readonly initialRequested?: boolean | undefined;
}

/**
 * Displays a clear waitlist request card when no approved kitchens deliver within radius,
 * capturing neighbourhood demand via `submitLocationWaitlistAction` with a fallback browse CTA.
 */
export function UnserviceableAreaCard({
  latitude,
  longitude,
  areaLabel,
  postalCode,
  userEmail,
  initialRequested = false,
}: UnserviceableAreaCardProps) {
  const router = useRouter();
  const areaKey = buildWaitlistAreaKey(areaLabel, postalCode);
  const [email, setEmail] = useState(userEmail ?? "");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedAreaKey, setSubmittedAreaKey] = useState<string | null>(
    initialRequested ? areaKey : null
  );
  const [alreadyExistsFeedback, setAlreadyExistsFeedback] = useState(initialRequested);
  const [isPending, startTransition] = useTransition();

  const isAlreadyRequested = Boolean(initialRequested) || submittedAreaKey === areaKey;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage("Please enter your email address so we can notify you.");
      return;
    }

    startTransition(async () => {
      const result = await submitLocationWaitlistAction({
        latitude,
        longitude,
        areaLabel,
        postalCode: postalCode ?? null,
        contactEmail: trimmedEmail,
      });

      if (!result.ok) {
        if (result.error.code === "CONFLICT") {
          setSubmittedAreaKey(areaKey);
          setAlreadyExistsFeedback(true);
          router.refresh();
          return;
        }
        setErrorMessage(result.error.message);
        return;
      }

      setSubmittedAreaKey(areaKey);
      setAlreadyExistsFeedback(false);
      router.refresh();
    });
  }

  return (
    <Card className="border-border-subtle bg-surface">
      <CardHeader className="gap-2">
        <div className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className="bg-primary-subtle text-primary flex size-11 shrink-0 items-center justify-center rounded-full"
          >
            <MapPinOff className="size-5" />
          </div>
          <div className="space-y-1">
            <CardTitle className="text-lg">
              We aren&apos;t delivering to {areaLabel} yet — request kitchens here!
            </CardTitle>
            <p className="text-text-secondary text-sm leading-relaxed">
              We open new home kitchens based on neighbourhood demand. Leave your email and we will
              notify you as soon as verified cooks launch near you.
            </p>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {isAlreadyRequested ? (
          <div
            role="status"
            className="border-success/30 bg-success-bg text-success flex items-center gap-2 rounded-[var(--radius-md)] border px-3.5 py-3 text-sm font-medium"
          >
            <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
            <span>
              {alreadyExistsFeedback || initialRequested
                ? `Request already saved! We'll email you when home kitchens open in ${areaLabel}.`
                : `Request saved! We'll email you when home kitchens open in ${areaLabel}.`}
            </span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <label
                htmlFor="waitlist-contact-email"
                className="text-text-primary block text-sm font-medium"
              >
                Email address for launch alert
              </label>
              <Input
                id="waitlist-contact-email"
                name="contactEmail"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                error={Boolean(errorMessage)}
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isPending}
              className="shrink-0"
            >
              {!isPending ? <BellRing aria-hidden="true" className="size-4" /> : null}
              <span>Notify Me When We Launch</span>
            </Button>
          </form>
        )}

        {errorMessage ? (
          <p role="alert" className="text-error text-sm font-medium">
            {errorMessage}
          </p>
        ) : null}

        <div className="border-border-subtle flex flex-wrap items-center gap-3 border-t pt-3">
          <Button
            asChild
            variant="outline"
            size="md"
            onClick={() => {
              clearDeviceLocation();
            }}
          >
            <Link href={routes.public.kitchens}>Browse All Active Areas</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
