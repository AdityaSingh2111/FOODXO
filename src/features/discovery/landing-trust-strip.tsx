// src/features/discovery/landing-trust-strip.tsx
// Concise everyday trust pillars and interactive FAQ Accordion for cut-offs, FSSAI, and UPI.
import { Clock, ReceiptIndianRupee, ShieldCheck } from "lucide-react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";

const TRUST_PILLARS = [
  {
    id: "fssai",
    icon: ShieldCheck,
    title: "FSSAI-Verified Home Kitchens",
    description: "Every home chef passes FSSAI and hygiene checks before going live.",
  },
  {
    id: "cutoffs",
    icon: Clock,
    title: "Cooked Fresh After You Order",
    description: "Small daily batches cooked strictly for confirmed orders—never stale leftovers.",
  },
  {
    id: "pricing",
    icon: ReceiptIndianRupee,
    title: "Zero Surge Fees — Direct UPI",
    description: "Clear menu prices, honest packaging fees, and simple UPI checkout.",
  },
] as const;

const FAQ_ENTRIES = [
  {
    id: "cutoffs",
    question: "How do cut-off times work?",
    answer:
      "Chefs lock slot orders before cooking begins so fresh groceries are prepped only for confirmed orders.",
  },
  {
    id: "fssai",
    question: "How are home kitchens verified?",
    answer:
      "We verify active FSSAI registration, area compliance, and kitchen hygiene before any menu goes live.",
  },
  {
    id: "upi",
    question: "How does UPI payment work?",
    answer:
      "Scan the UPI QR or copy the UPI ID shown on your order page, pay in any UPI app, and submit the 12-digit UTR reference.",
  },
] as const;

/**
 * Displays three scannable everyday trust benefits plus an interactive FAQ accordion.
 */
export function LandingTrustStrip() {
  return (
    <section aria-labelledby="trust-pillars-heading" className="space-y-6">
      <div className="space-y-4">
        <h2 id="trust-pillars-heading" className="font-display text-text-primary text-xl font-bold">
          Why neighbours order here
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
      </div>

      <div className="space-y-3">
        <h2
          id="faq-heading"
          className="font-display text-text-primary text-lg font-bold sm:text-xl"
        >
          Quick answers
        </h2>
        <Accordion type="single" defaultValue="cutoffs">
          {FAQ_ENTRIES.map((entry) => (
            <AccordionItem key={entry.id} value={entry.id}>
              <AccordionTrigger>{entry.question}</AccordionTrigger>
              <AccordionContent>{entry.answer}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
