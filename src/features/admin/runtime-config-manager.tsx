// src/features/admin/runtime-config-manager.tsx
// Admin runtime configuration viewer and guarded editor backed by Zod runtimeConfigValueSchemas.
"use client";

import { Pencil, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";
import { RuntimeConfigModal } from "@/features/admin/runtime-config-modal";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { RUNTIME_CONFIG_KEYS } from "@/lib/validation";

import type { RuntimeConfigRowView } from "@/features/admin/runtime-config-modal";
import type { RuntimeConfigKey } from "@/lib/validation";

export interface RuntimeConfigManagerProps {
  readonly initialConfigs: readonly RuntimeConfigRowView[];
}

function findEditableConfigKey(rawKey: string): RuntimeConfigKey | null {
  return RUNTIME_CONFIG_KEYS.find((candidate) => candidate === rawKey) ?? null;
}

/**
 * Lists centralised `runtime_configs` thresholds with public/private visibility badges
 * and launches `RuntimeConfigModal` for schema-governed operational keys.
 */
export function RuntimeConfigManager({ initialConfigs }: RuntimeConfigManagerProps) {
  const router = useRouter();
  const [configs, setConfigs] = useState<readonly RuntimeConfigRowView[]>(initialConfigs);
  const [editingEntry, setEditingEntry] = useState<{
    readonly key: RuntimeConfigKey;
    readonly value: unknown;
  } | null>(null);

  function handleUpdated(updated: RuntimeConfigRowView) {
    setConfigs((prev) => prev.map((entry) => (entry.key === updated.key ? updated : entry)));
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
          Runtime configuration
        </h1>
        <p className="text-text-secondary text-sm">
          Central thresholds, pricing fees, and cut-off timers backed by versioned DB audits.
        </p>
      </div>

      <section aria-labelledby="admin-runtime-configs-heading">
        <h2 id="admin-runtime-configs-heading" className="sr-only">
          Active configuration entries
        </h2>

        {configs.length === 0 ? (
          <EmptyState
            icon={<Settings className="size-5" />}
            title="No runtime configs found"
            description="Seed runtime_configs entries to manage marketplace operational thresholds."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {configs.map((entry) => {
              const editableKey = findEditableConfigKey(entry.key);
              return (
                <Card key={entry.key} className="flex flex-col justify-between">
                  <CardHeader className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="font-mono text-sm sm:text-base">{entry.key}</CardTitle>
                      <Badge variant={entry.isPublic ? "accent" : "neutral"}>
                        {entry.isPublic ? "Public" : "Private"}
                      </Badge>
                    </div>
                    <CardDescription>Updated {formatIstDateTime(entry.updatedAt)}</CardDescription>
                  </CardHeader>

                  <CardContent className="flex flex-wrap items-center justify-between gap-3">
                    <code className="border-border-subtle bg-surface text-text-primary rounded-[var(--radius-sm)] border px-2.5 py-1 font-mono text-xs break-all">
                      {JSON.stringify(entry.value)}
                    </code>

                    {editableKey ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        onClick={() => setEditingEntry({ key: editableKey, value: entry.value })}
                        aria-label={`Edit ${entry.key}`}
                      >
                        <Pencil aria-hidden="true" className="size-4" />
                        <span>Edit</span>
                      </Button>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {editingEntry ? (
        <RuntimeConfigModal
          key={editingEntry.key}
          open={editingEntry !== null}
          onOpenChange={(open) => {
            if (!open) setEditingEntry(null);
          }}
          configKey={editingEntry.key}
          currentValue={editingEntry.value}
          onUpdated={handleUpdated}
        />
      ) : null}
    </div>
  );
}
