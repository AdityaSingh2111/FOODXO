// src/features/chef/chef-menu-modal.tsx
// Accessible adaptive modal for creating or editing a chef dish backed by upsertMenuItemAction.
"use client";

import { useState } from "react";

import { Button, ResponsiveModal, toast } from "@/components/ui";
import { ChefMenuFormFields } from "@/features/chef/chef-menu-form-fields";
import { DIETARY_TYPES, MEAL_CATEGORIES, menuItemInputSchema } from "@/lib/validation";
import { upsertMenuItemAction } from "@/server/actions/catalog.actions";

import type { MealCategory } from "@/config/defaults";
import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface ChefMenuItemView {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly portionDescription: string;
  readonly category: MealCategory;
  readonly dietaryType: DietaryType;
  readonly allergenTags: readonly string[];
  readonly basePricePaise: number;
  readonly packagingFeePaise: number;
  readonly photoUrl?: string | null | undefined;
  readonly isActive: boolean;
}

export interface ChefMenuModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly initialItem?: ChefMenuItemView | null | undefined;
  readonly onSaved: (saved: ChefMenuItemView) => void;
}

function toRupeesInput(paise: number): string {
  return (paise / 100).toFixed(paise % 100 === 0 ? 0 : 2);
}

/**
 * Collects dish metadata, converts rupee inputs into integer paise, validates with `menuItemInputSchema`,
 * and saves via `upsertMenuItemAction`.
 */
export function ChefMenuModal({ open, onOpenChange, initialItem, onSaved }: ChefMenuModalProps) {
  const isEditing = Boolean(initialItem);

  const [name, setName] = useState(initialItem?.name ?? "");
  const [description, setDescription] = useState(initialItem?.description ?? "");
  const [portionDescription, setPortionDescription] = useState(
    initialItem?.portionDescription ?? "1 full meal box"
  );
  const [category, setCategory] = useState<MealCategory>(initialItem?.category ?? "lunch");
  const [dietaryType, setDietaryType] = useState<DietaryType>(initialItem?.dietaryType ?? "veg");
  const [basePriceRupees, setBasePriceRupees] = useState(
    initialItem ? toRupeesInput(initialItem.basePricePaise) : "180"
  );
  const [packagingRupees, setPackagingRupees] = useState(
    initialItem ? toRupeesInput(initialItem.packagingFeePaise) : "15"
  );
  const [allergensText, setAllergensText] = useState(initialItem?.allergenTags.join(", ") ?? "");
  const [photoUrl, setPhotoUrl] = useState<string | null>(initialItem?.photoUrl ?? null);
  const [isActive, setIsActive] = useState(initialItem?.isActive ?? true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsedBase = Number(basePriceRupees);
    const parsedPack = Number(packagingRupees || "0");
    const basePricePaise = Number.isFinite(parsedBase) ? Math.round(parsedBase * 100) : -1;
    const packagingFeePaise = Number.isFinite(parsedPack) ? Math.round(parsedPack * 100) : -1;
    const allergenTags = allergensText
      .split(",")
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);

    const parsed = menuItemInputSchema.safeParse({
      name,
      description,
      portionDescription,
      category,
      dietaryType,
      allergenTags,
      basePricePaise,
      packagingFeePaise,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Check dish fields and try again.");
      return;
    }

    setIsSaving(true);
    try {
      const hadInitialPhoto = Boolean(initialItem?.photoUrl);
      const photoUpdate =
        photoUrl !== null ? { photoUrl } : hadInitialPhoto ? { photoUrl: null } : {};

      const result = await upsertMenuItemAction({
        ...parsed.data,
        ...photoUpdate,
        ...(initialItem ? { id: initialItem.id, isActive } : {}),
      });

      if (!result.ok) {
        setFormError(result.error.message);
        toast.error(result.error.message);
        return;
      }

      toast.success(isEditing ? "Dish updated." : "Dish added to menu catalog.");
      onSaved({
        id: result.data.id,
        name: result.data.name,
        description: result.data.description,
        portionDescription: result.data.portion_description,
        category: MEAL_CATEGORIES.find((c) => c === result.data.category) ?? "lunch",
        dietaryType: DIETARY_TYPES.find((d) => d === result.data.dietary_type) ?? "veg",
        allergenTags: result.data.allergen_tags,
        basePricePaise: result.data.base_price_paise,
        packagingFeePaise: result.data.packaging_fee_paise,
        photoUrl: result.data.photo_url,
        isActive: result.data.is_active,
      });
      onOpenChange(false);
    } catch {
      const fallback = "Unable to save dish right now.";
      setFormError(fallback);
      toast.error(fallback);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title={isEditing ? "Edit menu dish" : "Add menu dish"}
      description="Prices are entered in rupees and persisted strictly in integer paise."
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {formError ? (
          <div
            role="alert"
            className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2 text-sm font-medium"
          >
            {formError}
          </div>
        ) : null}

        <ChefMenuFormFields
          isEditing={isEditing}
          name={name}
          description={description}
          portionDescription={portionDescription}
          category={category}
          dietaryType={dietaryType}
          basePriceRupees={basePriceRupees}
          packagingRupees={packagingRupees}
          allergensText={allergensText}
          photoUrl={photoUrl}
          isActive={isActive}
          onNameChange={setName}
          onDescriptionChange={setDescription}
          onPortionChange={setPortionDescription}
          onCategoryChange={setCategory}
          onDietaryChange={setDietaryType}
          onBasePriceChange={setBasePriceRupees}
          onPackagingChange={setPackagingRupees}
          onAllergensChange={setAllergensText}
          onPhotoUrlChange={setPhotoUrl}
          onActiveChange={setIsActive}
        />

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="outline" size="md" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" size="lg" isLoading={isSaving}>
            {isSaving ? "Saving..." : isEditing ? "Save changes" : "Create dish"}
          </Button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
