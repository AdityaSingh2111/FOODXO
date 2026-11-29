// src/features/chef/dish-photo-uploader.tsx
// Accessible client uploader requesting 120s R2 presigned URLs for chef dish photos (max 5 MB).
"use client";

import { ImagePlus, Trash2, UtensilsCrossed } from "lucide-react";
import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";

import { Button, toast } from "@/components/ui";
import { requestDishPhotoUploadUrlAction } from "@/server/actions/storage.actions";

export interface DishPhotoUploaderProps {
  /** Existing dish photo URL when editing a menu item. */
  readonly initialUrl?: string | null | undefined;
  /** Called with the resolved public CDN URL after upload succeeds (or null when cleared). */
  readonly onUploaded: (publicUrl: string | null) => void;
  /** Disables interaction while parent form submits. */
  readonly disabled?: boolean | undefined;
}

const ALLOWED_DISH_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_DISH_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * Validates dish photos (JPEG/PNG/WebP up to 5 MB), requests a scoped R2 presigned PUT URL,
 * uploads directly to object storage, and displays an accessible aspect-[4/3] preview.
 */
export function DishPhotoUploader({
  initialUrl,
  onUploaded,
  disabled = false,
}: DishPhotoUploaderProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(initialUrl ?? null);
  const [objectPreviewUrl, setObjectPreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (objectPreviewUrl) {
        URL.revokeObjectURL(objectPreviewUrl);
      }
    };
  }, [objectPreviewUrl]);

  async function handleFileSelection(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    setUploadError(null);
    setStatusMessage(null);

    const normalizedType = file.type.trim().toLowerCase();
    if (!ALLOWED_DISH_IMAGE_TYPES.has(normalizedType)) {
      const msg = "Please choose a JPEG, PNG, or WebP image file.";
      setUploadError(msg);
      toast.error(msg);
      return;
    }

    if (file.size <= 0 || file.size > MAX_DISH_IMAGE_BYTES) {
      const msg = "Dish photograph must be 5 MB or smaller.";
      setUploadError(msg);
      toast.error(msg);
      return;
    }

    setIsUploading(true);
    try {
      const presignResult = await requestDishPhotoUploadUrlAction({
        contentType: normalizedType,
        fileSizeBytes: file.size,
      });

      if (!presignResult.ok) {
        setUploadError(presignResult.error.message);
        toast.error(presignResult.error.message);
        return;
      }

      const uploadResponse = await fetch(presignResult.data.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": normalizedType,
        },
        body: file,
      });

      if (!uploadResponse.ok) {
        const msg = "Direct image upload failed. Please try again.";
        setUploadError(msg);
        toast.error(msg);
        return;
      }

      if (presignResult.data.publicUrl) {
        if (objectPreviewUrl) {
          URL.revokeObjectURL(objectPreviewUrl);
          setObjectPreviewUrl(null);
        }
        setPreviewUrl(presignResult.data.publicUrl);
        onUploaded(presignResult.data.publicUrl);
        setStatusMessage("Dish photograph uploaded.");
        toast.success("Dish photograph uploaded.");
      } else {
        const localBlobUrl = URL.createObjectURL(file);
        if (objectPreviewUrl) {
          URL.revokeObjectURL(objectPreviewUrl);
        }
        setObjectPreviewUrl(localBlobUrl);
        setPreviewUrl(localBlobUrl);
        onUploaded(null);
        setStatusMessage("Uploaded to storage (public CDN base URL unconfigured in this env).");
        toast.success("Dish photograph uploaded to storage.");
      }
    } catch {
      const fallback = "Unable to upload dish photograph right now.";
      setUploadError(fallback);
      toast.error(fallback);
    } finally {
      setIsUploading(false);
    }
  }

  function handleClear() {
    if (objectPreviewUrl) {
      URL.revokeObjectURL(objectPreviewUrl);
      setObjectPreviewUrl(null);
    }
    setPreviewUrl(null);
    setUploadError(null);
    setStatusMessage(null);
    onUploaded(null);
  }

  return (
    <div className="border-border-subtle bg-surface space-y-3 rounded-[var(--radius-lg)] border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label htmlFor={inputId} className="text-text-primary block text-sm font-medium">
            Dish photograph (optional)
          </label>
          <p className="text-text-secondary text-xs">JPEG, PNG, or WebP · Max 5 MB</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={disabled || isUploading}
            onChange={handleFileSelection}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="md"
            disabled={disabled}
            isLoading={isUploading}
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus aria-hidden="true" className="size-4" />
            <span>{previewUrl ? "Replace photo" : "Upload dish photo"}</span>
          </Button>

          {previewUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="md"
              disabled={disabled || isUploading}
              onClick={handleClear}
              aria-label="Remove dish photograph"
              className="min-w-11 px-2"
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          ) : null}
        </div>
      </div>

      {previewUrl ? (
        <div className="border-border-subtle bg-bg relative aspect-[4/3] w-full max-w-xs overflow-hidden rounded-[var(--radius-md)] border">
          <Image
            unoptimized
            fill
            src={previewUrl}
            alt="Uploaded dish preview"
            sizes="320px"
            className="object-cover"
          />
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="border-border-subtle bg-surface-muted text-text-tertiary flex h-24 items-center justify-center rounded-[var(--radius-md)] border border-dashed text-xs"
        >
          <UtensilsCrossed className="mr-1.5 size-4" />
          <span>No dish photograph uploaded yet</span>
        </div>
      )}

      {uploadError ? (
        <p role="alert" className="text-error text-xs font-medium">
          {uploadError}
        </p>
      ) : statusMessage ? (
        <p role="status" className="text-success text-xs font-medium">
          {statusMessage}
        </p>
      ) : null}
    </div>
  );
}
