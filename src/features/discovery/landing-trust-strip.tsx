// src/features/discovery/landing-trust-strip.tsx
// Slim, borderless three-item everyday trust strip anchored cleanly beneath discovery shelves.
import { Clock, MapPin, ShieldCheck } from "lucide-react";

const TRUST_ITEMS = [
  { id: "fssai", icon: ShieldCheck, label: "FSSAI Verified Kitchens" },
  { id: "fresh", icon: Clock, label: "Cooked Fresh per Slot" },
  { id: "delivery", icon: MapPin, label: "Direct Neighborhood Delivery" },
] as const;

/**
 * Minimal borderless trust bar highlighting kitchen verification, fresh batch cooking, and
 * direct neighborhood delivery without boxed cards or FAQ clutter.
 */
export function LandingTrustStrip() {
  return (
    <section
      aria-label="Quality and delivery guarantees"
      className="border-border-subtle/70 flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-y py-3.5"
    >
      {TRUST_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <p
            key={item.id}
            className="text-text-secondary inline-flex items-center gap-2 text-xs font-medium sm:text-sm"
          >
            <Icon aria-hidden="true" className="text-primary size-4 shrink-0" />
            <span>{item.label}</span>
          </p>
        );
      })}
    </section>
  );
}
