// src/features/settings/profile-details-card.tsx
// Authenticated /settings profile card allowing customers to update display name and phone number.
"use client";

import { Check, Save, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Card, CardContent, CardHeader, Input, toast } from "@/components/ui";
import { normalizeIndianPhone, updateProfileSchema } from "@/lib/validation";
import { updateProfileAction } from "@/server/actions/identity.actions";

export interface ProfileDetailsCardProps {
  readonly initialFullName: string | null;
  readonly initialPhoneE164: string | null;
  readonly email: string | null;
}

/**
 * Allows customers to edit their display name and optional Indian mobile number directly in `/settings`.
 */
export function ProfileDetailsCard({
  initialFullName,
  initialPhoneE164,
  email,
}: ProfileDetailsCardProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initialFullName ?? "");
  const [phone, setPhone] = useState(initialPhoneE164 ?? "");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFieldError(null);
    setJustSaved(false);

    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();
    const normalizedPhone = trimmedPhone ? normalizeIndianPhone(trimmedPhone) : "";

    const parsed = updateProfileSchema.safeParse({
      fullName: trimmedName,
      phone: normalizedPhone,
    });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? "Please check your profile details.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await updateProfileAction({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone ?? "",
      });
      if (!res.ok) {
        setFieldError(res.error.message);
        toast.error(res.error.message);
        return;
      }
      setFullName(res.data.full_name ?? parsed.data.fullName);
      setPhone(res.data.phone_e164 ?? "");
      setJustSaved(true);
      toast.success("Profile updated.");
      router.refresh();
    } catch {
      toast.error("Could not update profile right now.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Card data-testid="profile-details-card">
      <CardHeader className="flex flex-row items-center gap-2.5">
        <UserRound aria-hidden="true" className="text-primary size-5 shrink-0" />
        <h2 className="font-display text-text-primary text-lg leading-snug font-semibold tracking-tight">
          Profile Details
        </h2>
      </CardHeader>

      <CardContent>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-full-name"
                className="text-text-primary block text-sm font-medium"
              >
                Display Name
              </label>
              <Input
                id="profile-full-name"
                name="fullName"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setJustSaved(false);
                }}
                placeholder="Your name"
                maxLength={100}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-phone"
                className="text-text-primary block text-sm font-medium"
              >
                Mobile Number <span className="text-text-tertiary font-normal">(optional)</span>
              </label>
              <Input
                id="profile-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setJustSaved(false);
                }}
                placeholder="e.g. 9876543210 or +919876543210"
              />
            </div>
          </div>

          {email ? (
            <p className="text-text-secondary text-xs">
              Signed-in email: <span className="text-text-primary font-medium">{email}</span>
            </p>
          ) : null}

          {fieldError ? (
            <p role="alert" className="text-error text-xs font-medium">
              {fieldError}
            </p>
          ) : null}

          <div className="flex items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isSaving}
              disabled={isSaving}
            >
              {justSaved ? (
                <Check aria-hidden="true" className="size-4" />
              ) : (
                <Save aria-hidden="true" className="size-4" />
              )}
              <span>{justSaved ? "Saved" : "Save Profile"}</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
