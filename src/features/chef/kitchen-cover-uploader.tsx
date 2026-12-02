// src/features/chef/kitchen-cover-uploader.tsx
// Approved-chef Home Kitchen Workspace photo submission panel gated by mandatory Admin verification.
"use client";

import { Camera, Clock, ImageOff, Loader2, ShieldCheck } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";

import { Button, Card, toast } from "@/components/ui";
import { routes } from "@/config/routes";

export interface KitchenCoverUploaderProps {
  readonly kitchenName: string;
  readonly initialCoverUrl: string | null;
}

const ALLOWED_COVER_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_COVER_BYTES = 5 * 1024 * 1024;

/** Allows approved home chefs to submit a workspace cover photo for mandatory Admin verification. */
export function KitchenCoverUploader({ kitchenName, initialCoverUrl }: KitchenCoverUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setStatusError(null);
    const mime = file.type.trim().toLowerCase();
    if (mime && !ALLOWED_COVER_MIMES.has(mime)) {
      const msg = "Upload a JPG, PNG, or WebP photo of your kitchen workspace.";
      setStatusError(msg);
      toast.error(msg);
      return;
    }
    if (file.size <= 0 || file.size > MAX_COVER_BYTES) {
      const msg = "Kitchen photo must be 5 MB or smaller.";
      setStatusError(msg);
      toast.error(msg);
      return;
    }

    setBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(routes.api.chefCoverUpload, { method: "POST", body: formData });
      const payload = (await res.json().catch(() => null)) as {
        readonly ok?: boolean;
        readonly pendingApproval?: boolean;
        readonly error?: string;
      } | null;

      if (!res.ok || !payload?.ok) {
        const msg = payload?.error ?? "Unable to upload kitchen photo right now. Please try again.";
        setStatusError(msg);
        toast.error(msg);
        return;
      }

      const notice =
        "New kitchen workspace photo submitted for Admin review. Your live storefront photo stays unchanged until approved.";
      setPendingNotice(notice);
      toast.success("Kitchen workspace photo submitted for Admin verification.");
    } catch {
      const msg = "Upload interrupted. Please check your connection and try again.";
      setStatusError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-border-subtle bg-surface-elevated space-y-4 p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-text-primary flex items-center gap-2 text-base font-semibold">
            <ShieldCheck aria-hidden="true" className="text-success size-4 shrink-0" />
            <span>Home Kitchen Workspace Photo</span>
          </h2>
          <p className="text-text-secondary text-sm">
            Shown inside Kitchen info &amp; FSSAI and Daily Tiffins on {kitchenName}&apos;s
            storefront after Admin verification.
          </p>
        </div>

        <input
          ref={inputRef}
          id="chef-kitchen-cover-input"
          type="file"
          aria-label={`Upload Home Kitchen Workspace photo for ${kitchenName}`}
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => void handleFileChange(e)}
        />
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="min-h-[48px] px-4 text-xs font-semibold sm:text-sm"
        >
          {busy ? (
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <Camera aria-hidden="true" className="size-4" />
          )}
          <span>{initialCoverUrl ? "Submit New Photo" : "Upload Kitchen Photo"}</span>
        </Button>
      </div>

      {pendingNotice ? (
        <p
          role="status"
          className="border-border-subtle bg-surface-muted text-text-primary flex items-start gap-2 rounded-[var(--radius-md)] border p-3 text-xs font-medium"
        >
          <Clock aria-hidden="true" className="text-primary mt-0.5 size-4 shrink-0" />
          <span>{pendingNotice}</span>
        </p>
      ) : null}

      {statusError ? (
        <p role="alert" className="text-error text-xs font-medium">
          {statusError}
        </p>
      ) : null}

      {initialCoverUrl ? (
        <div className="border-border-subtle bg-surface-muted relative aspect-[16/9] w-full max-w-md overflow-hidden rounded-[var(--radius-md)] border">
          <Image
            unoptimized
            fill
            src={initialCoverUrl}
            alt={`${kitchenName} workspace cover photo`}
            sizes="(max-width: 640px) 100vw, 448px"
            className="object-cover"
          />
        </div>
      ) : (
        <div className="border-border-subtle bg-surface-muted/60 text-text-secondary flex items-center gap-2.5 rounded-[var(--radius-md)] border border-dashed p-4 text-xs">
          <ImageOff aria-hidden="true" className="size-4 shrink-0" />
          <span>
            No workspace cover published yet. Upload a clear daylight photo of your clean cooking
            and packing area for Admin review.
          </span>
        </div>
      )}
    </Card>
  );
}
