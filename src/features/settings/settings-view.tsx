// src/features/settings/settings-view.tsx
// Modular authenticated /settings dashboard consolidating Push, Notification Prefs, Dining/MFA, and DPDP tools.
"use client";

import { ChefHat, Lock, MapPin, Save, SlidersHorizontal, Sprout, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge, Button, Card, CardContent, CardHeader, Switch, toast } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { DpdpPrivacyCard } from "@/features/settings/dpdp-privacy-card";
import { PREFERENCE_ROWS } from "@/features/settings/notification-preference-rows";
import { ProfileDetailsCard } from "@/features/settings/profile-details-card";
import { PushOptInCard } from "@/features/settings/push-opt-in-card";
import { setVegMode, useVegMode } from "@/lib/preferences/veg-mode";
import { updateNotificationPreferencesAction } from "@/server/actions/settings.actions";

import type { SettingsSnapshotView } from "@/lib/domain/notifications.types";

export interface SettingsViewProps {
  readonly snapshot: SettingsSnapshotView;
  readonly favoriteKitchensSlot?: React.ReactNode | undefined;
  readonly referralSlot?: React.ReactNode | undefined;
}

/** Renders `/settings` with saved kitchens, notification alerts, dining & security, referrals, and privacy tools. */
export function SettingsView({ snapshot, favoriteKitchensSlot, referralSlot }: SettingsViewProps) {
  const [prefs, setPrefs] = useState(snapshot.preferences);
  const [isSaving, setIsSaving] = useState(false);
  const pureVegEnabled = useVegMode(false);

  async function handleSavePreferences(event: React.FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    try {
      const res = await updateNotificationPreferencesAction({
        inAppEnabled: prefs.inAppEnabled,
        emailEnabled: prefs.emailEnabled,
        pushEnabled: prefs.pushEnabled,
        orderUpdates: prefs.orderUpdates,
        subscriptionUpdates: prefs.subscriptionUpdates,
        marketingOptIn: prefs.marketingOptIn,
      });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      setPrefs(res.data);
      toast.success("Notification preferences saved.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight">
          Settings
        </h1>
        <p className="text-text-secondary mt-1 text-sm">
          {snapshot.email ??
            snapshot.fullName ??
            "Account preferences, push notifications, and data privacy."}
        </p>
      </div>

      <ProfileDetailsCard
        initialFullName={snapshot.fullName}
        initialPhoneE164={snapshot.phoneE164 ?? null}
        email={snapshot.email}
      />

      {favoriteKitchensSlot}

      <PushOptInCard
        vapidPublicKey={snapshot.vapidPublicKey}
        initialPushEnabled={prefs.pushEnabled}
        initialDeviceCount={snapshot.activePushDevices}
        onDeviceStateChange={(enabled) => setPrefs((prev) => ({ ...prev, pushEnabled: enabled }))}
      />

      <Card>
        <CardHeader className="flex flex-row items-center gap-2.5">
          <SlidersHorizontal aria-hidden="true" className="text-primary size-5 shrink-0" />
          <h2 className="font-display text-text-primary text-lg leading-snug font-semibold tracking-tight">
            Notification Preferences
          </h2>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSavePreferences(e)} className="space-y-4">
            <div className="divide-border-subtle divide-y">
              {PREFERENCE_ROWS.map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between gap-4 py-3 first:pt-0"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <label htmlFor={row.id} className="text-text-primary block text-sm font-medium">
                      {row.label}
                    </label>
                    <p className="text-text-secondary text-xs leading-relaxed">{row.description}</p>
                  </div>
                  <Switch
                    id={row.id}
                    checked={prefs[row.key]}
                    onCheckedChange={(checked) =>
                      setPrefs((prev) => ({ ...prev, [row.key]: Boolean(checked) }))
                    }
                  />
                </div>
              ))}
            </div>

            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isSaving}
              disabled={isSaving}
            >
              <Save aria-hidden="true" className="size-4" />
              <span>Save Preferences</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center gap-2.5">
          <Lock aria-hidden="true" className="text-primary size-5 shrink-0" />
          <h2 className="font-display text-text-primary text-lg leading-snug font-semibold tracking-tight">
            Dining &amp; Security
          </h2>
        </CardHeader>
        <CardContent className="divide-border-subtle divide-y">
          <div className="flex items-center justify-between gap-4 pb-3">
            <div className="space-y-0.5">
              <label
                htmlFor="settings-pure-veg"
                className="text-text-primary flex items-center gap-1.5 text-sm font-medium"
              >
                <Sprout aria-hidden="true" className="text-success size-4" />
                <span>Pure Veg Mode</span>
              </label>
              <p className="text-text-secondary text-xs">
                Filter kitchens and menus to 100% pure vegetarian kitchens only.
              </p>
            </div>
            <Switch
              id="settings-pure-veg"
              checked={pureVegEnabled}
              onCheckedChange={(checked) => setVegMode(Boolean(checked))}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="text-text-primary text-sm font-medium">Two-Step Verification</p>
              <p className="text-text-secondary text-xs">
                Protect your account with an extra code from an authenticator app.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={snapshot.mfaEnrolled ? "success" : "neutral"}>
                {snapshot.mfaEnrolled ? "Enabled" : "Not set up"}
              </Badge>
              <Button asChild variant="outline" size="md">
                <Link href={routes.auth.mfaChallenge}>Manage</Link>
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="text-text-primary flex items-center gap-1.5 text-sm font-medium">
                <Wallet aria-hidden="true" className="text-primary size-4" />
                <span>Wallet &amp; Credits</span>
              </p>
              <p className="text-text-secondary text-xs">
                View your refund credits and promotional {brandConfig.name} Credits.
              </p>
            </div>
            <Button asChild variant="outline" size="md" className="min-h-[44px]">
              <Link href={routes.customer.wallet}>Open Wallet</Link>
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="text-text-primary flex items-center gap-1.5 text-sm font-medium">
                <MapPin aria-hidden="true" className="text-text-secondary size-4" />
                <span>Saved Delivery Addresses</span>
              </p>
              <p className="text-text-secondary text-xs">Add or update your delivery addresses.</p>
            </div>
            <Button asChild variant="outline" size="md">
              <Link href={routes.customer.addresses}>Open Addresses</Link>
            </Button>
          </div>

          {snapshot.isChef ? (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
              <div>
                <p className="text-text-primary flex items-center gap-1.5 text-sm font-medium">
                  <ChefHat aria-hidden="true" className="text-primary size-4" />
                  <span>Chef Kitchen &amp; Verification</span>
                </p>
                <p className="text-text-secondary text-xs">
                  Manage your kitchen photo, FSSAI details, and verification documents.
                </p>
              </div>
              <Button asChild variant="outline" size="md">
                <Link href={routes.chef.profile}>Chef Profile</Link>
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {referralSlot}
      <DpdpPrivacyCard deletionRequestedAt={snapshot.deletionRequestedAt} />
    </div>
  );
}
