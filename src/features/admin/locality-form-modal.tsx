// src/features/admin/locality-form-modal.tsx
// Accessible adaptive modal form for creating and editing admin service localities.
"use client";

import { useState } from "react";

import { Button, ResponsiveModal, toast } from "@/components/ui";
import { LocalityFormFields } from "@/features/admin/locality-form-fields";
import {
  createLocalitySchema,
  parseLocalityPincodesText,
  slugifyLocalityName,
  updateLocalitySchema,
} from "@/lib/validation";
import {
  createLocalityAction,
  updateLocalityAction,
} from "@/server/actions/admin-localities.actions";

import type {
  LocalityFieldKey,
  LocalityFormFieldsState,
} from "@/features/admin/locality-form-fields";
import type { AdminLocalityView } from "@/lib/validation";

export interface LocalityFormModalProps {
  /** Controlled modal visibility. */
  readonly open: boolean;
  /** Handler invoked when open state changes. */
  readonly onOpenChange: (open: boolean) => void;
  /** Present when editing an existing locality. */
  readonly initialLocality?: AdminLocalityView | null | undefined;
  /** Invoked with the persisted locality record upon success. */
  readonly onSaved: (saved: AdminLocalityView) => void;
}

function buildInitialFields(initialLocality?: AdminLocalityView | null): LocalityFormFieldsState {
  return {
    name: initialLocality?.name ?? "",
    slug: initialLocality?.slug ?? "",
    city: initialLocality?.city ?? "",
    stateName: initialLocality?.stateName ?? "",
    pincodesText: initialLocality ? initialLocality.pincodes.join(", ") : "",
    isActive: initialLocality?.isActive ?? true,
  };
}

/**
 * Renders create/edit service locality fields inside `ResponsiveModal` with Zod validation,
 * auto-slug derivation on create, and atomic server persistence.
 */
export function LocalityFormModal({
  open,
  onOpenChange,
  initialLocality,
  onSaved,
}: LocalityFormModalProps) {
  const isEditing = Boolean(initialLocality);
  const [fields, setFields] = useState<LocalityFormFieldsState>(() =>
    buildInitialFields(initialLocality)
  );
  const [slugTouched, setSlugTouched] = useState(isEditing);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<LocalityFieldKey, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  function clearFieldError(key: LocalityFieldKey) {
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  }

  function handleNameChange(nextName: string) {
    setFields((prev) => ({
      ...prev,
      name: nextName,
      slug: slugTouched ? prev.slug : slugifyLocalityName(nextName),
    }));
    clearFieldError("name");
    if (!slugTouched) clearFieldError("slug");
  }

  function handleSlugChange(nextSlug: string) {
    setSlugTouched(true);
    setFields((prev) => ({ ...prev, slug: nextSlug.toLowerCase() }));
    clearFieldError("slug");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const payload = {
      ...(initialLocality ? { id: initialLocality.id } : {}),
      name: fields.name,
      slug: fields.slug,
      city: fields.city,
      stateName: fields.stateName,
      pincodes: parseLocalityPincodesText(fields.pincodesText),
      isActive: fields.isActive,
    };

    const parsed = initialLocality
      ? updateLocalitySchema.safeParse(payload)
      : createLocalitySchema.safeParse(payload);

    if (!parsed.success) {
      const nextErrors: Partial<Record<LocalityFieldKey, string>> = {};
      for (const issue of parsed.error.issues) {
        const pathHead = issue.path[0] as LocalityFieldKey | undefined;
        if (pathHead && !nextErrors[pathHead]) {
          nextErrors[pathHead] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setFormError(parsed.error.issues[0]?.message ?? "Please review the highlighted fields.");
      return;
    }

    setFieldErrors({});
    setIsSaving(true);
    try {
      const res = initialLocality
        ? await updateLocalityAction(parsed.data)
        : await createLocalityAction(parsed.data);

      if (!res.ok) {
        setFormError(res.error.message);
        toast.error(res.error.message);
        return;
      }

      toast.success(
        isEditing ? `Updated locality "${res.data.name}".` : `Added locality "${res.data.name}".`
      );
      onSaved(res.data);
      onOpenChange(false);
    } catch {
      const fallback = "Unable to save service locality right now.";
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
      title={isEditing ? `Edit ${initialLocality?.name ?? "locality"}` : "Add service locality"}
      description="Configure neighbourhood name, canonical URL slug, and served 6-digit Indian PIN codes."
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

        <LocalityFormFields
          fields={fields}
          fieldErrors={fieldErrors}
          onNameChange={handleNameChange}
          onSlugChange={handleSlugChange}
          onCityChange={(city) => {
            setFields((prev) => ({ ...prev, city }));
            clearFieldError("city");
          }}
          onStateNameChange={(stateName) => {
            setFields((prev) => ({ ...prev, stateName }));
            clearFieldError("stateName");
          }}
          onPincodesTextChange={(pincodesText) => {
            setFields((prev) => ({ ...prev, pincodesText }));
            clearFieldError("pincodes");
          }}
          onIsActiveChange={(isActive) => setFields((prev) => ({ ...prev, isActive }))}
        />

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="outline" size="md" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" size="md" isLoading={isSaving}>
            {isSaving ? "Saving..." : isEditing ? "Save changes" : "Add locality"}
          </Button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
