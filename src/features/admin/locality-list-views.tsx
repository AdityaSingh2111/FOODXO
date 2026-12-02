// src/features/admin/locality-list-views.tsx
// Responsive desktop table and mobile stacked cards for Admin Service Localities.
"use client";

import { Pencil } from "lucide-react";

import { Badge, Button, Card, CardContent, Switch } from "@/components/ui";

import type { AdminLocalityView } from "@/lib/validation";

export interface LocalityListViewsProps {
  readonly localities: readonly AdminLocalityView[];
  readonly togglingId: string | null;
  readonly onToggleActive: (locality: AdminLocalityView, nextActive: boolean) => void;
  readonly onEdit: (locality: AdminLocalityView) => void;
}

function PincodeBadgeList({ pincodes }: { readonly pincodes: readonly string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {pincodes.map((pin) => (
        <Badge key={pin} variant="neutral" className="font-mono tabular-nums">
          {pin}
        </Badge>
      ))}
    </div>
  );
}

/**
 * Displays service localities as a sortable desktop table (`>= 768px`) and mobile stacked cards (`< 768px`).
 */
export function LocalityListViews({
  localities,
  togglingId,
  onToggleActive,
  onEdit,
}: LocalityListViewsProps) {
  return (
    <>
      <div className="border-border-subtle bg-surface hidden overflow-x-auto rounded-[var(--card-radius)] border md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-border-subtle bg-surface-muted text-text-secondary border-b text-xs uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                Locality
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                City &amp; State
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                PIN Codes
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Status
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-border-subtle divide-y">
            {localities.map((loc) => (
              <tr key={loc.id} className="hover:bg-surface-muted/50">
                <td className="px-4 py-3">
                  <p className="text-text-primary font-semibold">{loc.name}</p>
                  <p className="text-text-tertiary font-mono text-xs">/{loc.slug}</p>
                </td>
                <td className="text-text-secondary px-4 py-3">
                  {loc.city}
                  {loc.stateName ? `, ${loc.stateName}` : ""}
                </td>
                <td className="px-4 py-3">
                  <PincodeBadgeList pincodes={loc.pincodes} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <Switch
                      checked={loc.isActive}
                      disabled={togglingId === loc.id}
                      aria-label={`Toggle ${loc.name} active status`}
                      onCheckedChange={(checked) => onToggleActive(loc, checked)}
                    />
                    <Badge variant={loc.isActive ? "success" : "neutral"}>
                      {loc.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                </td>
                <td className="px-4 py-3 text-right">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => onEdit(loc)}
                    aria-label={`Edit ${loc.name}`}
                  >
                    <Pencil aria-hidden="true" className="size-4" />
                    <span>Edit</span>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 md:hidden">
        {localities.map((loc) => (
          <Card key={loc.id}>
            <CardContent className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-text-primary truncate text-base font-bold">{loc.name}</p>
                  <p className="text-text-tertiary truncate font-mono text-xs">/{loc.slug}</p>
                </div>
                <Badge variant={loc.isActive ? "success" : "neutral"} className="shrink-0">
                  {loc.isActive ? "Active" : "Inactive"}
                </Badge>
              </div>

              <p className="text-text-secondary text-sm">
                {loc.city}
                {loc.stateName ? `, ${loc.stateName}` : ""}
              </p>

              <PincodeBadgeList pincodes={loc.pincodes} />

              <div className="border-border-subtle flex items-center justify-between gap-3 border-t pt-3">
                <div className="flex items-center gap-2.5">
                  <Switch
                    checked={loc.isActive}
                    disabled={togglingId === loc.id}
                    aria-label={`Toggle ${loc.name} active status`}
                    onCheckedChange={(checked) => onToggleActive(loc, checked)}
                  />
                  <span className="text-text-secondary text-sm font-medium">
                    {loc.isActive ? "Zone active" : "Zone inactive"}
                  </span>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={() => onEdit(loc)}
                  aria-label={`Edit ${loc.name}`}
                >
                  <Pencil aria-hidden="true" className="size-4" />
                  <span>Edit</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
