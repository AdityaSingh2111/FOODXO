// src/features/subscriptions/weekly-thali-preview-sheet.tsx
// Responsive Mon-Sat weekly menu preview modal with today highlight and ?tab=plans deep-link.
"use client";

import Link from "next/link";

import { Badge, Button, ResponsiveModal } from "@/components/ui";
import { routes } from "@/config/routes";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { WeeklyMenu } from "@/lib/validation";

export interface WeeklyThaliPreviewData {
  readonly planName: string;
  readonly mealSlot: "lunch" | "dinner";
  readonly menu: WeeklyMenu;
}

export interface WeeklyThaliPreviewSheetProps {
  readonly kitchenName: string;
  readonly kitchenSlug: string;
  readonly preview: WeeklyThaliPreviewData;
  readonly lowestPerMealPaise: number | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

const WEEKDAY_LABELS: ReadonlyArray<{ readonly key: keyof WeeklyMenu; readonly label: string }> = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
];

function getTodayIstKey(): keyof WeeklyMenu | null {
  const istNow = new Date(Date.now() + 330 * 60 * 1000);
  const keys: ReadonlyArray<keyof WeeklyMenu | null> = [
    null,
    "mon",
    "tue",
    "wed",
    "thu",
    "fri",
    "sat",
  ];
  return keys[istNow.getUTCDay()] ?? null;
}

/**
 * Displays the Mon-Sat weekly thali preview in a ResponsiveModal (BottomSheet on mobile,
 * Dialog on desktop) with a deep-link CTA to the kitchen's Tiffin Plans tab.
 */
export function WeeklyThaliPreviewSheet({
  kitchenName,
  kitchenSlug,
  preview,
  lowestPerMealPaise,
  open,
  onOpenChange,
}: WeeklyThaliPreviewSheetProps) {
  const todayKey = getTodayIstKey();
  const slotLabel = preview.mealSlot === "lunch" ? "Lunch" : "Dinner";
  const plansUrl = `${routes.public.kitchen(kitchenSlug)}?tab=plans`;

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title={`${slotLabel} menu — ${kitchenName}`}
      description={`${preview.planName} · Mon–Sat rotating schedule`}
      footer={
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {lowestPerMealPaise ? (
            <p className="text-text-secondary tabular-nums-currency text-sm">
              Starting at{" "}
              <strong className="text-text-primary">
                {formatInrFromPaise(lowestPerMealPaise)}/meal
              </strong>
            </p>
          ) : null}
          <Button asChild size="md" className="w-full sm:w-auto">
            <Link href={plansUrl}>View Plans &amp; Subscribe</Link>
          </Button>
        </div>
      }
    >
      <ul className="space-y-2" aria-label="Weekly tiffin menu">
        {WEEKDAY_LABELS.map(({ key, label }) => {
          const isToday = key === todayKey;
          return (
            <li
              key={key}
              className={[
                "border-border-subtle flex items-start gap-3 rounded-[var(--card-radius)] border p-3",
                isToday ? "bg-primary-subtle border-primary/30" : "bg-surface",
              ].join(" ")}
            >
              <div className="min-w-20">
                <span className="text-text-secondary text-xs font-semibold tracking-wide uppercase">
                  {label}
                </span>
                {isToday ? (
                  <Badge variant="accent" className="mt-1">
                    Today
                  </Badge>
                ) : null}
              </div>
              <p className="text-text-primary flex-1 text-sm leading-snug">{preview.menu[key]}</p>
            </li>
          );
        })}
      </ul>
    </ResponsiveModal>
  );
}
