// src/features/discovery/landing-how-it-works.tsx
// Connected three-step visual pre-order timeline explaining locality selection, reservation, and UPI tracking.
import { CalendarClock, MapPinned, QrCode } from "lucide-react";

import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    icon: MapPinned,
    title: "Pick Your Locality & Meal Slot",
    description:
      "Filter verified neighbourhood kitchens serving your PIN code and open the upcoming lunch or dinner batch.",
  },
  {
    step: "02",
    icon: CalendarClock,
    title: "Reserve Fresh Portions Before Cut-Off",
    description:
      "Select portions within live kitchen inventory before the slot cut-off timer expires.",
  },
  {
    step: "03",
    icon: QrCode,
    title: "Pay via UPI & Track Kitchen Prep",
    description:
      "Scan the UPI QR or submit your 12-digit UTR on your order card to follow kitchen updates through delivery.",
  },
] as const;

/**
 * Three-step responsive visual pre-order timeline guiding diners from discovery to UPI tracking.
 */
export function LandingHowItWorks() {
  return (
    <section aria-labelledby="how-it-works-heading" className="space-y-4">
      <div className="space-y-1">
        <h2 id="how-it-works-heading" className="font-display text-text-primary text-xl font-bold">
          How pre-ordering works
        </h2>
        <p className="text-text-secondary text-sm">
          Three straightforward steps from choosing a kitchen to fresh doorstep delivery.
        </p>
      </div>

      <div className="relative">
        <div
          aria-hidden="true"
          className="bg-border-subtle absolute top-7 right-12 left-12 hidden h-0.5 md:block"
        />
        <ol className="relative z-[1] grid gap-4 md:grid-cols-3">
          {HOW_IT_WORKS_STEPS.map((entry) => {
            const Icon = entry.icon;
            return (
              <li key={entry.step}>
                <Card className="bg-surface-raised h-full">
                  <CardHeader className="space-y-2 pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="accent" className="tabular-nums-currency">
                        Step {entry.step}
                      </Badge>
                      <span
                        aria-hidden="true"
                        className="bg-primary-subtle text-primary inline-flex size-8 items-center justify-center rounded-full"
                      >
                        <Icon className="size-4" />
                      </span>
                    </div>
                    <CardTitle className="text-base">{entry.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CardDescription className="text-sm leading-relaxed">
                      {entry.description}
                    </CardDescription>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
