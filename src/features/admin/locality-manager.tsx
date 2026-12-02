// src/features/admin/locality-manager.tsx
// Responsive AAL2 Admin service localities manager with search, create/edit modal, and active toggles.
"use client";

import { MapPinned, Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Card, CardContent, CardHeader, EmptyState, Input, toast } from "@/components/ui";
import { LocalityFormModal } from "@/features/admin/locality-form-modal";
import { LocalityListViews } from "@/features/admin/locality-list-views";
import { toggleLocalityActiveAction } from "@/server/actions/admin-localities.actions";

import type { AdminLocalityView } from "@/lib/validation";

export interface LocalityManagerProps {
  /** Initial list of service localities ordered alphabetically. */
  readonly initialLocalities: readonly AdminLocalityView[];
}

function sortLocalitiesByName(items: readonly AdminLocalityView[]): AdminLocalityView[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name));
}

function matchesSearchQuery(locality: AdminLocalityView, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  return (
    locality.name.toLowerCase().includes(normalizedQuery) ||
    locality.slug.toLowerCase().includes(normalizedQuery) ||
    locality.city.toLowerCase().includes(normalizedQuery) ||
    locality.stateName.toLowerCase().includes(normalizedQuery) ||
    locality.pincodes.some((pin) => pin.includes(normalizedQuery))
  );
}

/**
 * Renders database-driven service localities with KPI summary, search filter,
 * instant activation toggles, and create/edit modal workflows.
 */
export function LocalityManager({ initialLocalities }: LocalityManagerProps) {
  const router = useRouter();
  const [localities, setLocalities] = useState<readonly AdminLocalityView[]>(initialLocalities);
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLocality, setEditingLocality] = useState<AdminLocalityView | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const activeCount = localities.filter((loc) => loc.isActive).length;
  const uniquePincodeCount = new Set(localities.flatMap((loc) => loc.pincodes)).size;
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleLocalities = localities.filter((loc) => matchesSearchQuery(loc, normalizedQuery));

  function openCreateModal() {
    setEditingLocality(null);
    setModalOpen(true);
  }

  function openEditModal(locality: AdminLocalityView) {
    setEditingLocality(locality);
    setModalOpen(true);
  }

  function handleSaved(saved: AdminLocalityView) {
    setLocalities((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      const next = exists
        ? prev.map((item) => (item.id === saved.id ? saved : item))
        : [...prev, saved];
      return sortLocalitiesByName(next);
    });
    router.refresh();
  }

  async function handleToggleActive(locality: AdminLocalityView, nextActive: boolean) {
    setTogglingId(locality.id);
    try {
      const res = await toggleLocalityActiveAction({ id: locality.id, isActive: nextActive });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }

      setLocalities((prev) => prev.map((item) => (item.id === res.data.id ? res.data : item)));
      toast.success(
        res.data.isActive
          ? `${res.data.name} is now active.`
          : `${res.data.name} has been deactivated.`
      );
      router.refresh();
    } catch {
      toast.error("Unable to update locality activation right now.");
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-3 sm:space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
        <div className="space-y-0.5 sm:space-y-1">
          <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
            Service Localities
          </h1>
          <p className="text-text-secondary hidden text-sm sm:block">
            Manage neighbourhood zones, served PIN codes, and public activation across discovery,
            addresses, and chef onboarding.
          </p>
        </div>

        <Button type="button" size="lg" onClick={openCreateModal}>
          <Plus aria-hidden="true" className="size-4" />
          <span>Add Locality</span>
        </Button>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-1">
            <p className="text-text-secondary text-xs font-medium">Total Localities</p>
          </CardHeader>
          <CardContent className="pt-0">
            <p className="font-display text-text-primary text-2xl font-bold tabular-nums">
              {localities.length}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <p className="text-text-secondary text-xs font-medium">Active Service Zones</p>
          </CardHeader>
          <CardContent className="pt-0">
            <p className="font-display text-text-primary text-2xl font-bold tabular-nums">
              {activeCount}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <p className="text-text-secondary text-xs font-medium">Covered PIN Codes</p>
          </CardHeader>
          <CardContent className="pt-0">
            <p className="font-display text-text-primary text-2xl font-bold tabular-nums">
              {uniquePincodeCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {localities.length > 0 ? (
        <div className="relative max-w-md">
          <Search
            aria-hidden="true"
            className="text-text-tertiary pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
          />
          <Input
            type="search"
            aria-label="Filter localities"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by locality, city, or PIN code..."
            className="pl-10"
          />
        </div>
      ) : null}

      <section aria-labelledby="admin-localities-list-heading">
        <h2 id="admin-localities-list-heading" className="sr-only">
          Configured service localities
        </h2>
        {localities.length === 0 ? (
          <EmptyState
            icon={<MapPinned className="size-5" />}
            title="No service localities configured"
            description="Add an active neighbourhood zone with verified PIN codes so customers and chefs can select it."
            action={
              <Button type="button" size="md" onClick={openCreateModal}>
                Add first locality
              </Button>
            }
          />
        ) : visibleLocalities.length === 0 ? (
          <EmptyState
            icon={<Search className="size-5" />}
            title="No matching localities"
            description="Try another locality name, slug, city, or 6-digit PIN code."
            action={
              <Button type="button" variant="outline" size="md" onClick={() => setSearchQuery("")}>
                Clear search
              </Button>
            }
          />
        ) : (
          <LocalityListViews
            localities={visibleLocalities}
            togglingId={togglingId}
            onToggleActive={(loc, checked) => void handleToggleActive(loc, checked)}
            onEdit={openEditModal}
          />
        )}
      </section>

      {modalOpen ? (
        <LocalityFormModal
          key={editingLocality?.id ?? "new-locality"}
          open={modalOpen}
          onOpenChange={setModalOpen}
          initialLocality={editingLocality}
          onSaved={handleSaved}
        />
      ) : null}
    </div>
  );
}
