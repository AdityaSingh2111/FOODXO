// src/features/subscriptions/weekly-thali-preview-sheet.tsx
// Responsive Mon-Sun weekly menu preview modal with today highlight and ?tab=plans deep-link.
"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { Badge, Button, ResponsiveModal } from "@/components/ui";
import { resolveDishPhotoUrl } from "@/config/meal-photos";
import { routes } from "@/config/routes";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { TiffinMealSlot, TiffinServiceDays, WeeklyMenu } from "@/lib/validation";

export interface WeeklyThaliPreviewData {
  readonly planName: string;
  readonly mealSlot: TiffinMealSlot;
  readonly serviceDays?: TiffinServiceDays | undefined;
  readonly menu: WeeklyMenu;
}

export interface WeeklyThaliPreviewSheetProps {
  readonly kitchenName: string;
  readonly kitchenSlug: string;
  readonly preview: WeeklyThaliPreviewData;
  readonly lowestPerMealPaise: number | null;
  readonly coverPhotoUrl?: string | null | undefined;
  readonly coverImageUrl?: string | null | undefined;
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
  { key: "sun", label: "Sunday" },
];

const SLOT_LABELS: Record<TiffinMealSlot, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
};

function getTodayIstKey(): keyof WeeklyMenu | null {
  const istNow = new Date(Date.now() + 330 * 60 * 1000);
  const keys: ReadonlyArray<keyof WeeklyMenu> = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  return keys[istNow.getUTCDay()] ?? null;
}

/**
 * Displays the Mon-Sun (or Mon-Sat) weekly thali preview in a ResponsiveModal with a
 * deep-link CTA to the kitchen's Tiffin Plans tab.
 */
export function WeeklyThaliPreviewSheet({
  kitchenName,
  kitchenSlug,
  preview,
  lowestPerMealPaise,
  coverPhotoUrl,
  coverImageUrl,
  open,
  onOpenChange,
}: WeeklyThaliPreviewSheetProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const todayKey = getTodayIstKey();
  const slotLabel = SLOT_LABELS[preview.mealSlot];
  const resolvedPhotoUrl = resolveDishPhotoUrl(
    coverPhotoUrl ?? coverImageUrl,
    `${preview.planName}-${preview.mealSlot}`
  );
  const hasSunday = preview.serviceDays === "everyday" || Boolean(preview.menu.sun);
  const visibleRows = hasSunday
    ? WEEKDAY_LABELS.filter((row) => Boolean(preview.menu[row.key]))
    : WEEKDAY_LABELS.filter((row) => row.key !== "sun" && Boolean(preview.menu[row.key]));
  const plansUrl = `${routes.public.kitchen(kitchenSlug)}?tab=plans`;

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title={`${slotLabel} menu — ${kitchenName}`}
      description={`${preview.planName} · ${hasSunday ? "Mon–Sun everyday schedule" : "Mon–Sat rotating schedule"}`}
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
      {!imageFailed ? (
        <div className="border-border-subtle bg-surface-muted relative mb-3 aspect-[16/9] max-h-36 w-full overflow-hidden rounded-[var(--card-radius)] border">
          <Image
            unoptimized
            fill
            loading="eager"
            decoding="sync"
            src={resolvedPhotoUrl}
            alt={`${slotLabel} thali preview from ${kitchenName}`}
            sizes="(max-width: 640px) 100vw, 480px"
            className="object-cover"
            onError={() => setImageFailed(true)}
          />
        </div>
      ) : null}
      <ul className="space-y-2" aria-label="Weekly tiffin menu">
        {visibleRows.map(({ key, label }) => {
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
