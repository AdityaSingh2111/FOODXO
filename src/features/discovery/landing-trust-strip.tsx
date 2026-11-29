// src/features/discovery/landing-trust-strip.tsx
// Quality pillars and interactive FAQ Accordion explaining cut-offs, FSSAI checks, and UPI verification.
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

const FAQ_ENTRIES = [
  {
    id: "cutoffs",
    question: "How do pre-order cut-off windows work?",
    answer:
      "Each home chef sets a dedicated IST cut-off time per lunch or dinner slot so groceries are sourced fresh for confirmed portion counts only. Once a slot cut-off passes, ordering locks automatically.",
  },
  {
    id: "fssai",
    question: "How are home kitchens verified before going live?",
    answer:
      "Every kitchen undergoes document verification including active FSSAI registration, locality compliance checks, and hygiene review before publishing daily menus.",
  },
  {
    id: "upi",
    question: "How does direct UPI payment and UTR verification work?",
    answer:
      "Scan the UPI QR or copy the verified merchant UPI ID shown on your order page, complete the exact transfer in your UPI app, and submit the 12-digit UTR reference. Operations reviewers verify settlement before kitchen prep begins.",
  },
] as const;

/**
 * Displays three scannable quality/pricing commitments plus an interactive FAQ accordion.
 */
export function LandingTrustStrip() {
  return (
    <section aria-labelledby="trust-pillars-heading" className="space-y-6">
      <div className="space-y-4">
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
      </div>

      <div className="space-y-3">
        <h2
          id="faq-heading"
          className="font-display text-text-primary text-lg font-bold sm:text-xl"
        >
          Common pre-ordering questions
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
