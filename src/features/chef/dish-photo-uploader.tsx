// src/features/chef/dish-photo-uploader.tsx
// Accessible client uploader resizing dish photos and routing via /api/chef/dish-photo-upload relay.
"use client";

import { ImagePlus, Trash2, UtensilsCrossed } from "lucide-react";
import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";

import { Button, toast } from "@/components/ui";
import { routes } from "@/config/routes";
import { downscaleImageFileForUpload } from "@/lib/media/client-image-resize";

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
 * Downscales dish photos client-side (<= 900px, < 1.5 MB) and uploads through the authenticated
 * `/api/chef/dish-photo-upload` relay (EXIF/GPS stripped & WebP optimized on server).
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
      const preparedFile = await downscaleImageFileForUpload(file, {
        maxEdge: 900,
        maxTargetBytes: 1_500_000,
      });

      const formData = new FormData();
      formData.set("file", preparedFile);

      const uploadResponse = await fetch(routes.api.chefDishPhotoUpload, {
        method: "POST",
        body: formData,
      });

      if (uploadResponse.status === 413) {
        const msg = "Dish photograph exceeds the server upload limit (4 MB). Use a smaller image.";
        setUploadError(msg);
        toast.error(msg);
        return;
      }

      const body = (await uploadResponse.json().catch(() => null)) as {
        readonly ok?: boolean;
        readonly publicUrl?: string | null;
        readonly error?: string;
      } | null;

      if (!uploadResponse.ok || !body?.ok) {
        const msg = body?.error ?? "Unable to upload dish photograph right now.";
        setUploadError(msg);
        toast.error(msg);
        return;
      }

      if (body.publicUrl) {
        if (objectPreviewUrl) {
          URL.revokeObjectURL(objectPreviewUrl);
          setObjectPreviewUrl(null);
        }
        setPreviewUrl(body.publicUrl);
        onUploaded(body.publicUrl);
        setStatusMessage("Dish photograph uploaded.");
        toast.success("Dish photograph uploaded.");
      } else {
        const localBlobUrl = URL.createObjectURL(preparedFile);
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
