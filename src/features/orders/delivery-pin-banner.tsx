// src/features/orders/delivery-pin-banner.tsx
// High-contrast customer Delivery Handover PIN display shown strictly during out_for_delivery.
import { KeyRound } from "lucide-react";

import { Card, CardContent } from "@/components/ui";

export interface DeliveryPinBannerProps {
  readonly pin: string;
}

/** Displays the spaced 4-digit handover PIN (`tabular-nums`) for meal delivery verification. */
export function DeliveryPinBanner({ pin }: DeliveryPinBannerProps) {
  const spacedPin = pin.split("").join(" ");

  return (
    <Card className="border-primary/40 bg-primary-subtle/50">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="bg-primary text-primary-fg mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)]">
            <KeyRound aria-hidden="true" className="size-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-text-primary text-sm font-bold">Delivery Handover PIN</p>
            <p className="text-text-secondary text-xs leading-snug">
              Share this 4-digit PIN when receiving your meal.
            </p>
          </div>
        </div>
        <div
          aria-label={`Delivery handover PIN ${pin}`}
          className="border-primary/35 bg-surface text-primary rounded-[var(--radius-md)] border px-4 py-2 font-mono text-xl font-extrabold tracking-widest tabular-nums"
        >
          {spacedPin}
        </div>
      </CardContent>
    </Card>
  );
}
