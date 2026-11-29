// src/features/chef/chef-menu-form-fields.tsx
// Accessible dish creation/editing input fields for the Chef catalog modal.
"use client";

import {
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from "@/components/ui";
import { DishPhotoUploader } from "@/features/chef/dish-photo-uploader";
import { DIETARY_TYPES, MEAL_CATEGORIES } from "@/lib/validation";

import type { MealCategory } from "@/config/defaults";
import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface ChefMenuFormFieldsProps {
  readonly isEditing: boolean;
  readonly name: string;
  readonly description: string;
  readonly portionDescription: string;
  readonly category: MealCategory;
  readonly dietaryType: DietaryType;
  readonly basePriceRupees: string;
  readonly packagingRupees: string;
  readonly allergensText: string;
  readonly photoUrl?: string | null | undefined;
  readonly isActive: boolean;
  readonly onNameChange: (val: string) => void;
  readonly onDescriptionChange: (val: string) => void;
  readonly onPortionChange: (val: string) => void;
  readonly onCategoryChange: (val: MealCategory) => void;
  readonly onDietaryChange: (val: DietaryType) => void;
  readonly onBasePriceChange: (val: string) => void;
  readonly onPackagingChange: (val: string) => void;
  readonly onAllergensChange: (val: string) => void;
  readonly onPhotoUrlChange?: ((url: string | null) => void) | undefined;
  readonly onActiveChange: (val: boolean) => void;
}

/**
 * Form controls for chef dish metadata, rupee pricing inputs, and allergen tags.
 */
export function ChefMenuFormFields({
  isEditing,
  name,
  description,
  portionDescription,
  category,
  dietaryType,
  basePriceRupees,
  packagingRupees,
  allergensText,
  photoUrl,
  isActive,
  onNameChange,
  onDescriptionChange,
  onPortionChange,
  onCategoryChange,
  onDietaryChange,
  onBasePriceChange,
  onPackagingChange,
  onAllergensChange,
  onPhotoUrlChange,
  onActiveChange,
}: ChefMenuFormFieldsProps) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <label htmlFor="dish-name" className="text-text-primary block text-sm font-medium">
          Dish name
        </label>
        <Input id="dish-name" value={name} onChange={(e) => onNameChange(e.target.value)} />
      </div>

      <div className="space-y-1">
        <label htmlFor="dish-desc" className="text-text-primary block text-sm font-medium">
          Description
        </label>
        <Textarea
          id="dish-desc"
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label id="dish-category-label" className="text-text-primary block text-sm font-medium">
            Meal category
          </label>
          <Select
            value={category}
            onValueChange={(val) => {
              const matched = MEAL_CATEGORIES.find((entry) => entry === val);
              if (matched) onCategoryChange(matched);
            }}
          >
            <SelectTrigger aria-labelledby="dish-category-label">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MEAL_CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <label id="dish-diet-label" className="text-text-primary block text-sm font-medium">
            Dietary mark
          </label>
          <Select
            value={dietaryType}
            onValueChange={(val) => {
              const matched = DIETARY_TYPES.find((entry) => entry === val);
              if (matched) onDietaryChange(matched);
            }}
          >
            <SelectTrigger aria-labelledby="dish-diet-label">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DIETARY_TYPES.map((diet) => (
                <SelectItem key={diet} value={diet}>
                  {diet}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor="dish-portion" className="text-text-primary block text-sm font-medium">
            Portion size
          </label>
          <Input
            id="dish-portion"
            value={portionDescription}
            onChange={(e) => onPortionChange(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="dish-price" className="text-text-primary block text-sm font-medium">
            Price (₹)
          </label>
          <Input
            id="dish-price"
            inputMode="decimal"
            value={basePriceRupees}
            onChange={(e) => onBasePriceChange(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="dish-packaging" className="text-text-primary block text-sm font-medium">
            Packaging (₹)
          </label>
          <Input
            id="dish-packaging"
            inputMode="decimal"
            value={packagingRupees}
            onChange={(e) => onPackagingChange(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="dish-allergens" className="text-text-primary block text-sm font-medium">
          Allergen tags (comma separated)
        </label>
        <Input
          id="dish-allergens"
          value={allergensText}
          onChange={(e) => onAllergensChange(e.target.value)}
          placeholder="dairy, gluten, nuts"
        />
      </div>

      {onPhotoUrlChange ? (
        <DishPhotoUploader initialUrl={photoUrl} onUploaded={onPhotoUrlChange} />
      ) : null}

      {isEditing ? (
        <div className="flex items-center justify-between pt-1">
          <label htmlFor="dish-active-switch" className="text-text-primary text-sm font-medium">
            Available for schedules
          </label>
          <Switch id="dish-active-switch" checked={isActive} onCheckedChange={onActiveChange} />
        </div>
      ) : null}
    </div>
  );
}
