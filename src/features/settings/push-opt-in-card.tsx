// src/features/settings/push-opt-in-card.tsx
// Contextual Web Push opt-in card with iOS standalone install prompt and live Test Push button.
"use client";

import { BellRing, Smartphone, Volume2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { Badge, Button, Card, CardContent, CardHeader, toast } from "@/components/ui";
import { routes } from "@/config/routes";
import {
  SERVER_PUSH_SUPPORT_SNAPSHOT,
  getBrowserPushSupportSnapshot,
  subscribePushSupportNoop,
  vapidBase64ToUint8Array,
} from "@/features/settings/push-browser-helpers";
import { openInstallGuide, usePwaInstall } from "@/lib/pwa/pwa-install-store";
import { sendTestPushNotificationAction } from "@/server/actions/settings.actions";

export interface PushOptInCardProps {
  readonly vapidPublicKey: string | null;
  readonly initialPushEnabled: boolean;
  readonly initialDeviceCount: number;
  readonly onDeviceStateChange?: ((enabled: boolean, countDelta: number) => void) | undefined;
}

/**
 * Device-aware Web Push registration card triggering permission prompts strictly on user click
 * and guiding non-standalone iOS Safari users cleanly to Add to Home Screen first.
 */
export function PushOptInCard({
  vapidPublicKey,
  initialPushEnabled,
  initialDeviceCount,
  onDeviceStateChange,
}: PushOptInCardProps) {
  const pwaState = usePwaInstall();
  const support = useSyncExternalStore(
    subscribePushSupportNoop,
    getBrowserPushSupportSnapshot,
    () => SERVER_PUSH_SUPPORT_SNAPSHOT
  );

  const [deviceCount, setDeviceCount] = useState(initialDeviceCount);
  const [pushEnabled, setPushEnabled] = useState(initialPushEnabled);
  const [permissionOverride, setPermissionOverride] = useState<NotificationPermission | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const effectivePermission = permissionOverride ?? support.permission;
  const isIosBrowser = pwaState.platform === "ios-safari" || pwaState.platform === "ios-webview";
  const needsIosInstall = isIosBrowser && !pwaState.isStandalone;

  async function handleEnablePush() {
    if (!vapidPublicKey || !support.supported) return;
    setIsBusy(true);
    try {
      const perm = await Notification.requestPermission();
      setPermissionOverride(perm);
      if (perm !== "granted") {
        toast.error("Notification permission was not granted in your browser.");
        return;
      }

      const reg =
        (await navigator.serviceWorker.getRegistration("/")) ??
        (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
      await navigator.serviceWorker.ready;

      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidBase64ToUint8Array(vapidPublicKey),
      });
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        toast.error("Browser returned an incomplete push subscription key.");
        return;
      }

      const res = await fetch(routes.api.pushSubscription, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
      });
      if (!res.ok) {
        toast.error("Could not save push registration right now.");
        return;
      }

      setPushEnabled(true);
      setDeviceCount((c) => Math.max(1, c + (deviceCount === 0 ? 1 : 0)));
      onDeviceStateChange?.(true, 1);
      toast.success("Push alerts enabled on this device.");
    } catch {
      toast.error("Unable to enable browser push notifications.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDisableDevice() {
    if (!support.supported) return;
    setIsBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      const endpoint = sub?.endpoint;
      if (sub) await sub.unsubscribe().catch(() => false);
      if (endpoint) {
        await fetch(routes.api.pushSubscription, {
          method: "DELETE",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
      }
      setDeviceCount((c) => Math.max(0, c - 1));
      if (deviceCount <= 1) setPushEnabled(false);
      onDeviceStateChange?.(deviceCount > 1, -1);
      toast.success("Push notifications paused for this device.");
    } catch {
      toast.error("Could not disable push alerts right now.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleTestPush() {
    setIsBusy(true);
    try {
      const res = await sendTestPushNotificationAction();
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(`Test push sent to ${String(res.data.sentCount)} device(s).`);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BellRing aria-hidden="true" className="text-primary size-5 shrink-0" />
          <h2 className="font-display text-text-primary text-lg leading-snug font-semibold tracking-tight">
            Native Device Push Alerts
          </h2>
        </div>
        <Badge variant={pushEnabled && deviceCount > 0 ? "success" : "neutral"}>
          {deviceCount > 0 ? `${String(deviceCount)} device(s)` : "Off"}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-3">
        <p className="text-text-secondary text-sm leading-relaxed">
          Receive lock-screen sound and vibration alerts for confirmed orders, chef kitchen prep,
          and daily tiffin updates even when the browser is closed.
        </p>

        {needsIosInstall ? (
          <div className="border-border-subtle bg-surface-muted/70 space-y-2.5 rounded-[var(--radius-lg)] border p-3.5">
            <p className="text-text-primary text-sm font-medium">
              Install to Home Screen to enable native push alerts on iPhone and iPad.
            </p>
            <Button type="button" variant="outline" size="md" onClick={openInstallGuide}>
              <Smartphone aria-hidden="true" className="size-4" />
              <span>How to Install App</span>
            </Button>
          </div>
        ) : !vapidPublicKey ? (
          <p className="text-text-tertiary text-xs">
            Push alerts will activate once server VAPID keys are configured.
          </p>
        ) : !support.supported ? (
          <p className="text-text-tertiary text-xs">
            This browser does not support Web Push notifications.
          </p>
        ) : effectivePermission === "denied" ? (
          <p className="text-error text-sm font-medium">
            Notifications are blocked in your browser site settings. Allow notifications there to
            enable device alerts.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={isBusy}
              onClick={() => void handleEnablePush()}
            >
              <BellRing aria-hidden="true" className="size-4" />
              <span>
                {effectivePermission === "granted" && deviceCount > 0
                  ? "Refresh Device Subscription"
                  : "Enable Push Notifications"}
              </span>
            </Button>

            {deviceCount > 0 ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  disabled={isBusy}
                  onClick={() => void handleTestPush()}
                >
                  <Volume2 aria-hidden="true" className="size-4" />
                  <span>Send Test Push</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  disabled={isBusy}
                  onClick={() => void handleDisableDevice()}
                >
                  Disable on This Device
                </Button>
              </>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
