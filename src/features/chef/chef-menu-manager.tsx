// src/features/chef/chef-menu-manager.tsx
// Chef reusable dish list manager with dietary badges, MoneyDisplay prices, and modal editor.
"use client";

import { Pencil, Plus, Utensils } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { DietaryMark, FoodImageWithFallback, MoneyDisplay } from "@/components/patterns";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  StatusIndicator,
} from "@/components/ui";
import { resolveDishPhotoUrl } from "@/config/meal-photos";
import { ChefMenuModal } from "@/features/chef/chef-menu-modal";

import type { CulinaryArtworkVariant } from "@/components/patterns";
import type { ChefMenuItemView } from "@/features/chef/chef-menu-modal";
import type { DietaryType } from "@/lib/validation/catalog.schema";

const ARTWORK_BY_DIET = {
  veg: "dish-veg",
  egg: "dish-egg",
  non_veg: "dish-non-veg",
} as const satisfies Record<DietaryType, CulinaryArtworkVariant>;

export interface ChefMenuManagerProps {
  readonly initialItems: readonly ChefMenuItemView[];
}

/**
 * Displays all kitchen menu dishes and coordinates create/edit flows via `ChefMenuModal`.
 */
export function ChefMenuManager({ initialItems }: ChefMenuManagerProps) {
  const router = useRouter();
  const [items, setItems] = useState<readonly ChefMenuItemView[]>(initialItems);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ChefMenuItemView | null>(null);

  function openCreate() {
    setEditingItem(null);
    setModalOpen(true);
  }

  function openEdit(item: ChefMenuItemView) {
    setEditingItem(item);
    setModalOpen(true);
  }

  function handleSaved(saved: ChefMenuItemView) {
    setItems((prev) => {
      const exists = prev.some((entry) => entry.id === saved.id);
      if (exists) {
        return prev.map((entry) => (entry.id === saved.id ? saved : entry));
      }
      return [saved, ...prev];
    });
    router.refresh();
  }

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div>
          <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
            Kitchen dish catalog
          </h1>
          <p className="text-text-secondary hidden text-sm sm:block">
            Create reusable dishes with clear portion notes, dietary marks, and allergens.
          </p>
        </div>

        <Button type="button" size="lg" onClick={openCreate}>
          <Plus aria-hidden="true" className="size-4" />
          <span>Add dish</span>
        </Button>
      </div>

      <section aria-labelledby="chef-menu-items-heading">
        <h2 id="chef-menu-items-heading" className="sr-only">
          Your kitchen dishes
        </h2>

        {items.length === 0 ? (
          <EmptyState
            icon={<Utensils className="size-5" />}
            title="No dishes in your menu yet"
            description="Add your signature home-cooked dishes before publishing a daily schedule."
            action={
              <Button type="button" size="lg" onClick={openCreate}>
                Add your first dish
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {items.map((item) => (
              <Card key={item.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <DietaryMark dietaryType={item.dietaryType} />
                    <StatusIndicator
                      label={item.isActive ? "Active" : "Inactive"}
                      tone={item.isActive ? "success" : "neutral"}
                    />
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="border-border-subtle bg-surface-muted relative size-14 shrink-0 overflow-hidden rounded-[var(--radius-md)] border">
                      <FoodImageWithFallback
                        src={resolveDishPhotoUrl(item.photoUrl, item.id)}
                        alt={item.name}
                        sizes="56px"
                        fallbackVariant={ARTWORK_BY_DIET[item.dietaryType]}
                        fallbackClassName="p-1.5"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <CardTitle className="truncate text-base">{item.name}</CardTitle>
                      <CardDescription className="line-clamp-2">{item.description}</CardDescription>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-2.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="neutral">{item.category}</Badge>
                    <MoneyDisplay amountPaise={item.basePricePaise} size="md" />
                  </div>
                  <p className="text-text-secondary text-xs">
                    Portion: {item.portionDescription}
                    {item.packagingFeePaise > 0
                      ? ` · Packaging ₹${(item.packagingFeePaise / 100).toFixed(0)}`
                      : ""}
                  </p>
                  {item.allergenTags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {item.allergenTags.map((tag) => (
                        <Badge key={tag} variant="warning">
                          Contains {tag}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </CardContent>

                <CardFooter className="border-border-subtle bg-surface justify-end border-t pt-3">
                  <Button type="button" variant="outline" size="md" onClick={() => openEdit(item)}>
                    <Pencil aria-hidden="true" className="size-4" />
                    <span>Edit dish</span>
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        )}
      </section>

      {modalOpen ? (
        <ChefMenuModal
          key={editingItem?.id ?? "new-dish"}
          open={modalOpen}
          onOpenChange={setModalOpen}
          initialItem={editingItem}
          onSaved={handleSaved}
        />
      ) : null}
    </div>
  );
}
