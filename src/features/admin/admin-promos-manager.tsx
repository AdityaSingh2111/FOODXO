// src/features/admin/admin-promos-manager.tsx
// AAL2 Admin console orchestrating promo creation and active lifecycle toggles.
"use client";

import { Power, Tag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Badge, Button, Card } from "@/components/ui";
import { AdminPromoCreateCard } from "@/features/admin/admin-promo-create-card";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";
import { adminCreatePromoAction, adminTogglePromoAction } from "@/server/actions/growth.actions";

import type { CreatePromoDraftPayload } from "@/features/admin/admin-promo-create-card";
import type { AdminPromoView } from "@/lib/domain/growth.types";

export interface AdminPromosManagerProps {
  readonly initialPromos: readonly AdminPromoView[];
}

/** Interactive AAL2 promo code campaign creator and lifecycle toggle list. */
export function AdminPromosManager({ initialPromos }: AdminPromosManagerProps) {
  const router = useRouter();
  const [promos, setPromos] = useState(initialPromos);
  const [feedback, setFeedback] = useState<{
    readonly tone: "danger" | "success";
    readonly msg: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleCreate(payload: CreatePromoDraftPayload, resetForm: () => void) {
    setFeedback(null);
    startTransition(async () => {
      const res = await adminCreatePromoAction(payload);
      if (!res.ok) {
        setFeedback({ tone: "danger", msg: res.error.message });
        return;
      }
      setPromos((prev) => [res.data, ...prev]);
      resetForm();
      setFeedback({ tone: "success", msg: `Promo ${res.data.code} is now live.` });
      router.refresh();
    });
  }

  function handleToggle(promoId: string, currentlyActive: boolean) {
    setFeedback(null);
    startTransition(async () => {
      const res = await adminTogglePromoAction({ promoId, isActive: !currentlyActive });
      if (!res.ok) {
        setFeedback({ tone: "danger", msg: res.error.message });
        return;
      }
      setPromos((prev) => prev.map((p) => (p.id === promoId ? res.data : p)));
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <AdminPromoCreateCard isPending={isPending} feedback={feedback} onSubmit={handleCreate} />

      <div className="grid gap-3 sm:grid-cols-2">
        {promos.map((promo) => (
          <Card key={promo.id} className="space-y-2 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-text-primary flex items-center gap-1.5 font-mono text-sm font-bold">
                  <Tag aria-hidden="true" className="text-primary size-3.5" />
                  <span>{promo.code}</span>
                </p>
                <p className="text-text-secondary text-xs">{promo.title}</p>
              </div>
              <Badge variant={promo.isActive ? "success" : "neutral"}>
                {promo.isActive ? "Active" : "Paused"}
              </Badge>
            </div>

            <p className="text-text-secondary tabular-nums-currency text-xs">
              {promo.discountType === "flat_paise"
                ? `${formatInrFromPaise(promo.discountValue)} off`
                : `${String(Math.round(promo.discountValue / 100))}% off${promo.maxDiscountPaise ? ` up to ${formatInrFromPaise(promo.maxDiscountPaise)}` : ""}`}{" "}
              · Min {formatInrFromPaise(promo.minOrderPaise)} · Used {promo.redemptionCount}
              {promo.maxTotalRedemptions !== null ? `/${String(promo.maxTotalRedemptions)}` : ""}
            </p>
            <p className="text-text-tertiary text-[11px]">
              Created {formatIstDateTime(promo.createdAt)}
              {promo.firstOrderOnly ? " · First-order anti-fraud guard" : ""}
            </p>
            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={isPending}
              onClick={() => handleToggle(promo.id, promo.isActive)}
              className="min-h-[var(--control-hit-size)] gap-1.5 text-xs"
            >
              <Power aria-hidden="true" className="size-3.5" />
              <span>{promo.isActive ? "Pause Promo" : "Activate Promo"}</span>
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}
