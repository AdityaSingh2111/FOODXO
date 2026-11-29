// src/features/discovery/landing-trust-strip.tsx
// Three-pillar hygiene, fresh-batch pre-order, and pricing transparency strip for home page.
import { Clock, ReceiptIndianRupee, ShieldCheck } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";

const TRUST_PILLARS = [
  {
    id: "fssai",
    icon: ShieldCheck,
    title: "FSSAI-Verified Home Kitchens",
    description:
      "Every participating home kitchen submits verified FSSAI registration and compliance documents before going live.",
  },
  {
    id: "cutoffs",
    icon: Clock,
    title: "Small-Batch Pre-Order Cut-Offs",
    description:
      "Chefs cook fixed portion counts per meal window using fresh ingredients—no stale leftovers or mass assembly.",
  },
  {
    id: "pricing",
    icon: ReceiptIndianRupee,
    title: "Direct & Transparent Pricing",
    description:
      "Itemised meal prices, honest packaging fees, and clear UPI checkout with zero surge multipliers.",
  },
] as const;

/**
 * Displays three scannable quality and pricing commitments above discovery grids.
 */
export function LandingTrustStrip() {
  return (
    <section aria-labelledby="trust-pillars-heading" className="space-y-4">
      <h2 id="trust-pillars-heading" className="font-display text-text-primary text-xl font-bold">
        Why neighbours pre-order here
      </h2>

      <div className="grid gap-4 md:grid-cols-3">
        {TRUST_PILLARS.map((pillar) => {
          const Icon = pillar.icon;
          return (
            <Card key={pillar.id} className="bg-surface">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="bg-primary-subtle text-primary inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
                  >
                    <Icon className="size-4" />
                  </span>
                  <CardTitle className="text-base">{pillar.title}</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <CardDescription className="text-sm leading-relaxed">
                  {pillar.description}
                </CardDescription>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
