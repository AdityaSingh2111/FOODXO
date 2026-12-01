// src/features/discovery/craving-chips-rail.tsx
// Horizontally scrollable edge-bleeding craving chips linking directly into filtered /kitchens discovery.
import { CalendarDays, Clock, Coffee, Leaf, Moon, Sun, UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { routes } from "@/config/routes";

const CRAVING_CHIPS = [
  { label: "Daily Tiffins", href: `${routes.public.kitchens}?tiffin=1`, icon: CalendarDays },
  { label: "Pure Veg", href: `${routes.public.kitchens}?diet=pure_veg`, icon: Leaf },
  { label: "Open Now", href: `${routes.public.kitchens}?accepting=1`, icon: Clock },
  { label: "Breakfast", href: `${routes.public.kitchens}?slot=breakfast`, icon: Coffee },
  { label: "Lunch", href: `${routes.public.kitchens}?slot=lunch`, icon: Sun },
  { label: "Dinner", href: `${routes.public.kitchens}?slot=dinner`, icon: Moon },
  { label: "Thali", href: `${routes.public.kitchens}?q=Thali`, icon: UtensilsCrossed },
] as const;

/**
 * Edge-bleeding horizontal rail of 44px+ tappable craving chips placed immediately beneath
 * `LandingHero` so diners jump into filtered meals with one tap.
 */
export function CravingChipsRail() {
  return (
    <section aria-label="Browse by craving">
      <nav
        aria-label="Craving quick filters"
        data-testid="craving-chips-rail"
        className="-mx-4 flex scrollbar-none items-center gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0"
      >
        {CRAVING_CHIPS.map((chip) => {
          const Icon = chip.icon;
          return (
            <Link
              key={chip.label}
              href={chip.href}
              className="bg-surface border-border-subtle/80 text-text-primary hover:border-primary/40 hover:bg-primary-subtle/40 focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] shrink-0 items-center gap-1.5 rounded-[var(--badge-radius)] border px-3.5 text-sm font-medium whitespace-nowrap shadow-xs transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.96] motion-reduce:transform-none motion-reduce:active:scale-100"
            >
              <Icon aria-hidden="true" className="text-primary size-4 shrink-0" />
              <span>{chip.label}</span>
            </Link>
          );
        })}
      </nav>
    </section>
  );
}
