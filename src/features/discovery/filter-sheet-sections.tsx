// src/features/discovery/filter-sheet-sections.tsx
// Reusable filter pill sections for KitchenFiltersSheet (Sort By, Quick Filters, Meal Slot, Dietary, Locality).
"use client";

import { Button } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { cn } from "@/lib/utils/cn";

export interface DirectoryLocalityOption {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface KitchenFiltersDraft {
  readonly sort: string | null;
  readonly accepting: boolean;
  readonly verified: boolean;
  readonly tiffin: boolean;
  readonly slot: string | null;
  readonly veg: boolean;
  readonly locality: string | null;
}

const CHIP_CLASS =
  "min-h-[var(--control-hit-size)] rounded-[var(--badge-radius)] active:scale-95 transition-transform duration-150 motion-reduce:active:scale-100";

const SLOT_OPTIONS = [
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" },
] as const;

function FilterTogglePill({
  label,
  active,
  disabled,
  role,
  onSelect,
}: {
  readonly label: string;
  readonly active: boolean;
  readonly disabled: boolean;
  readonly role?: "radio" | undefined;
  readonly onSelect: () => void;
}) {
  const ariaState =
    role === "radio"
      ? { role: "radio" as const, "aria-checked": active }
      : { "aria-pressed": active };
  return (
    <Button
      type="button"
      size="md"
      disabled={disabled}
      preventDoubleClick={false}
      variant={active ? "primary" : "outline"}
      onClick={onSelect}
      className={cn(CHIP_CLASS)}
      {...ariaState}
    >
      {label}
    </Button>
  );
}

function FilterSection({
  headingId,
  title,
  children,
}: {
  readonly headingId: string;
  readonly title: string;
  readonly children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h3
        id={headingId}
        className="text-text-secondary text-xs font-semibold tracking-wide uppercase"
      >
        {title}
      </h3>
      {children}
    </section>
  );
}

export interface KitchenFilterSectionsProps {
  readonly draft: KitchenFiltersDraft;
  readonly localities: readonly DirectoryLocalityOption[];
  readonly hasCoordinates: boolean;
  readonly disabled: boolean;
  readonly onUpdateDraft: (updater: (prev: KitchenFiltersDraft) => KitchenFiltersDraft) => void;
}

/**
 * Renders the 5 scrollable filter and sort sections inside `KitchenFiltersSheet`.
 */
export function KitchenFilterSections({
  draft,
  localities,
  hasCoordinates,
  disabled,
  onUpdateDraft,
}: KitchenFilterSectionsProps) {
  const sortOptions = [
    { value: null, label: "Recommended" },
    { value: "open_first", label: "Open Now First" },
    ...(hasCoordinates ? [{ value: "nearest", label: "Nearest" }] : []),
  ] as const;

  return (
    <>
      <FilterSection headingId="filter-sort-heading" title="Sort By">
        <div
          role="radiogroup"
          aria-labelledby="filter-sort-heading"
          className="flex flex-wrap gap-2"
        >
          {sortOptions.map((option) => (
            <FilterTogglePill
              key={option.label}
              label={option.label}
              role="radio"
              active={
                draft.sort === option.value ||
                (option.value === null && draft.sort === "recommended")
              }
              disabled={disabled}
              onSelect={() =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  sort: option.value,
                  locality: option.value === "nearest" ? null : prev.locality,
                }))
              }
            />
          ))}
        </div>
      </FilterSection>

      <FilterSection headingId="filter-quick-heading" title="Quick Filters">
        <div className="flex flex-wrap gap-2">
          <FilterTogglePill
            label="Open now"
            active={draft.accepting}
            disabled={disabled}
            onSelect={() => onUpdateDraft((prev) => ({ ...prev, accepting: !prev.accepting }))}
          />
          <FilterTogglePill
            label={`${brandConfig.name} Verified Chef`}
            active={draft.verified}
            disabled={disabled}
            onSelect={() => onUpdateDraft((prev) => ({ ...prev, verified: !prev.verified }))}
          />
          <FilterTogglePill
            label="Daily Tiffins available"
            active={draft.tiffin}
            disabled={disabled}
            onSelect={() => onUpdateDraft((prev) => ({ ...prev, tiffin: !prev.tiffin }))}
          />
        </div>
      </FilterSection>

      <FilterSection headingId="filter-slot-heading" title="Meal Slot">
        <div className="flex flex-wrap gap-2">
          {SLOT_OPTIONS.map((slot) => (
            <FilterTogglePill
              key={slot.value}
              label={slot.label}
              active={draft.slot === slot.value}
              disabled={disabled}
              onSelect={() =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  slot: prev.slot === slot.value ? null : slot.value,
                }))
              }
            />
          ))}
        </div>
      </FilterSection>

      <FilterSection headingId="filter-diet-heading" title="Dietary">
        <div className="flex flex-wrap gap-2">
          <FilterTogglePill
            label="Pure Veg only"
            active={draft.veg}
            disabled={disabled}
            onSelect={() => onUpdateDraft((prev) => ({ ...prev, veg: !prev.veg }))}
          />
        </div>
      </FilterSection>

      {localities.length > 0 ? (
        <FilterSection headingId="filter-locality-heading" title="Locality / Area">
          <div className="flex flex-wrap gap-2">
            {localities.map((loc) => (
              <FilterTogglePill
                key={loc.id}
                label={loc.name}
                active={draft.locality === loc.slug}
                disabled={disabled}
                onSelect={() =>
                  onUpdateDraft((prev) => {
                    const nextLocality = prev.locality === loc.slug ? null : loc.slug;
                    return {
                      ...prev,
                      locality: nextLocality,
                      sort: nextLocality && prev.sort === "nearest" ? null : prev.sort,
                    };
                  })
                }
              />
            ))}
          </div>
        </FilterSection>
      ) : null}
    </>
  );
}
