// src/components/ui/confirm-dialog.tsx
// Standardised confirmation and destructive action modal built on ResponsiveModal + Button.
"use client";

import { Button } from "@/components/ui/button";
import { ResponsiveModal } from "@/components/ui/responsive-modal";

export interface ConfirmDialogProps {
  /** Controlled open state. */
  open: boolean;
  /** Callback invoked when the modal requests to close or open. */
  onOpenChange: (open: boolean) => void;
  /** Clear summary of the action requiring confirmation. */
  title: string;
  /** Optional explanation of consequences or reversibility. */
  description?: string | undefined;
  /** Label for the primary confirmation button. */
  confirmLabel?: string | undefined;
  /** Label for the cancel button. */
  cancelLabel?: string | undefined;
  /** Visual and semantic tone for the confirmation button. */
  tone?: "default" | "destructive" | undefined;
  /** Disables confirmation and cancellation while async work is in progress. */
  isLoading?: boolean | undefined;
  /** Handler invoked when the user confirms the action. */
  onConfirm: () => void;
  /** Optional supplemental content rendered inside the modal body. */
  children?: React.ReactNode | undefined;
}

/**
 * Shared responsive confirmation modal for destructive or high-stakes user/Chef/Admin actions.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "default",
  isLoading = false,
  onConfirm,
  children,
}: ConfirmDialogProps) {
  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={isLoading}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={tone === "destructive" ? "destructive" : "primary"}
            isLoading={isLoading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children ?? null}
    </ResponsiveModal>
  );
}
