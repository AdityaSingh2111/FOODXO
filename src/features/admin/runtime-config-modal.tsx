// src/features/admin/runtime-config-modal.tsx
// Modal editor for centrally governed runtime_configs thresholds enforcing Zod bounds and change reasons.
"use client";

import { useState } from "react";

import { Button, Input, ResponsiveModal, Switch, Textarea, toast } from "@/components/ui";
import { updateRuntimeConfigSchema } from "@/lib/validation";
import { updateRuntimeConfigAction } from "@/server/actions/admin-config.actions";

import type { RuntimeConfigKey } from "@/lib/validation";

export interface RuntimeConfigRowView {
  readonly key: string;
  readonly value: unknown;
  readonly isPublic: boolean;
  readonly updatedAt: string;
}

export interface RuntimeConfigModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly configKey: RuntimeConfigKey;
  readonly currentValue: unknown;
  readonly onUpdated: (updated: RuntimeConfigRowView) => void;
}

function serializeForEditor(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function parseEditorValue(
  configKey: RuntimeConfigKey,
  rawText: string,
  boolState: boolean
): unknown {
  if (configKey === "customerCancelBeforeAccept") {
    return boolState;
  }
  if (configKey === "lunchCutoffIst") {
    return rawText.trim();
  }
  if (configKey === "enabledMealCategories") {
    const trimmed = rawText.trim();
    if (trimmed.startsWith("[")) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return trimmed;
      }
    }
    return trimmed
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  }
  return Number(rawText.trim());
}

/**
 * Validates and submits centralised `runtime_configs` threshold mutations with mandatory audit reason.
 */
export function RuntimeConfigModal({
  open,
  onOpenChange,
  configKey,
  currentValue,
  onUpdated,
}: RuntimeConfigModalProps) {
  const isBoolKey = configKey === "customerCancelBeforeAccept";
  const [boolValue, setBoolValue] = useState(currentValue === true);
  const [textValue, setTextValue] = useState(() =>
    configKey === "enabledMealCategories" && Array.isArray(currentValue)
      ? currentValue.join(", ")
      : serializeForEditor(currentValue)
  );
  const [changeReason, setChangeReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const candidateValue = parseEditorValue(configKey, textValue, boolValue);
    const parsed = updateRuntimeConfigSchema.safeParse({
      key: configKey,
      value: candidateValue,
      changeReason,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Configuration value failed validation.");
      return;
    }

    setIsSaving(true);
    try {
      const result = await updateRuntimeConfigAction(parsed.data);
      if (!result.ok) {
        setError(result.error.message);
        toast.error(result.error.message);
        return;
      }

      toast.success(`Updated ${result.data.key}.`);
      onUpdated({
        key: result.data.key,
        value: result.data.value,
        isPublic: result.data.is_public,
        updatedAt: result.data.updated_at,
      });
      onOpenChange(false);
    } catch {
      const fallback = "Unable to update configuration right now.";
      setError(fallback);
      toast.error(fallback);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title={`Update ${configKey}`}
      description="Changes take effect immediately and record an immutable version snapshot."
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-3">
        {error ? (
          <div
            role="alert"
            className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2 text-sm font-medium"
          >
            {error}
          </div>
        ) : null}

        {isBoolKey ? (
          <div className="flex items-center justify-between py-1">
            <label htmlFor="cfg-bool-switch" className="text-text-primary text-sm font-medium">
              Allow customer cancellation before chef acceptance
            </label>
            <Switch id="cfg-bool-switch" checked={boolValue} onCheckedChange={setBoolValue} />
          </div>
        ) : (
          <div className="space-y-1">
            <label
              htmlFor="cfg-value-input"
              className="text-text-primary block text-sm font-medium"
            >
              New value
            </label>
            <Input
              id="cfg-value-input"
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
            />
          </div>
        )}

        <div className="space-y-1">
          <label
            htmlFor="cfg-change-reason"
            className="text-text-primary block text-sm font-medium"
          >
            Change reason (required, min 5 characters)
          </label>
          <Textarea
            id="cfg-change-reason"
            value={changeReason}
            onChange={(e) => setChangeReason(e.target.value)}
            placeholder="Approved fee adjustment effective this cycle"
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="md" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" size="md" isLoading={isSaving}>
            {isSaving ? "Saving..." : "Save setting"}
          </Button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
