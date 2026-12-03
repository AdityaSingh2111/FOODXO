// src/features/settings/settings-view.tsx
// Modular authenticated /settings dashboard consolidating Push, Notification Prefs, Dining/MFA, and DPDP tools.
"use client";

import { ChefHat, Lock, MapPin, Save, SlidersHorizontal, Sprout } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge, Button, Card, CardContent, CardHeader, Switch, toast } from "@/components/ui";
import { routes } from "@/config/routes";
import { DpdpPrivacyCard } from "@/features/settings/dpdp-privacy-card";
import { PushOptInCard } from "@/features/settings/push-opt-in-card";
import { setVegMode, useVegMode } from "@/lib/preferences/veg-mode";
import { updateNotificationPreferencesAction } from "@/server/actions/settings.actions";

import type { SettingsSnapshotView } from "@/lib/domain/notifications.types";

export interface SettingsViewProps {
  readonly snapshot: SettingsSnapshotView;
  readonly referralSlot?: React.ReactNode | undefined;
}

interface PreferenceRowDescriptor {
  readonly key:
    "inAppEnabled" | "emailEnabled" | "orderUpdates" | "subscriptionUpdates" | "marketingOptIn";
  readonly id: string;
  readonly label: string;
  readonly description: string;
}

const PREFERENCE_ROWS: readonly PreferenceRowDescriptor[] = [
  {
    key: "inAppEnabled",
    id: "pref-in-app",
    label: "In-App Bell Alerts",
    description: "Real-time notifications inside your header inbox and order trackers.",
  },
  {
    key: "emailEnabled",
    id: "pref-email",
    label: "Email Notifications",
    description: "Order confirmations, UPI verification receipts, and refund updates via email.",
  },
  {
    key: "orderUpdates",
    id: "pref-orders",
    label: "Order Updates",
    description: "Live kitchen acceptance, cooking start, dispatch, and delivery alerts.",
  },
  {
    key: "subscriptionUpdates",
    id: "pref-subs",
    label: "Daily Tiffin Updates",
    description: "Meal schedule activations, skip rollovers, and admin review status.",
  },
  {
    key: "marketingOptIn",
    id: "pref-marketing",
    label: "Offers & Announcements (Marketing Opt-In)",
    description: "Occasional neighborhood menu launches and locality announcements.",
  },
];

/** Renders `/settings` with a single `<h1>`, Push opt-in, channel preferences, referrals, MFA, and DPDP tools. */
export function SettingsView({ snapshot, referralSlot }: SettingsViewProps) {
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
              <p className="text-text-primary text-sm font-medium">Two-Factor Security (MFA)</p>
              <p className="text-text-secondary text-xs">
                Protect your account with an authenticator TOTP code.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={snapshot.mfaEnrolled ? "success" : "neutral"}>
                {snapshot.mfaEnrolled ? "Enabled" : "Not enrolled"}
              </Badge>
              <Button asChild variant="outline" size="md">
                <Link href={routes.auth.mfaChallenge}>Manage MFA</Link>
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="text-text-primary flex items-center gap-1.5 text-sm font-medium">
                <MapPin aria-hidden="true" className="text-text-secondary size-4" />
                <span>Saved Delivery Addresses</span>
              </p>
              <p className="text-text-secondary text-xs">
                Add or update neighborhood drop-off pins.
              </p>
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
                  <span>Chef Kitchen &amp; KYC Profile</span>
                </p>
                <p className="text-text-secondary text-xs">
                  Manage workspace photo, FSSAI details, and chef verification docs.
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
