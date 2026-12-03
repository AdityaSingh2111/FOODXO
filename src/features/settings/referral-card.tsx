// src/features/settings/referral-card.tsx
// Authenticated /settings Refer & Earn card with shareable code, invite stats, and new-user claim form.
"use client";

import { Check, Copy, Gift } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui";
import { formatInrFromPaise } from "@/lib/utils/money";
import { claimReferralCodeAction } from "@/server/actions/growth.actions";

import type { UserReferralSnapshot } from "@/lib/domain/growth.types";

export interface ReferralCardProps {
  readonly snapshot: UserReferralSnapshot;
}

/** Displays user referral code, earned reward promo vouchers, and new-customer claim input. */
export function ReferralCard({ snapshot }: ReferralCardProps) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [claimCode, setClaimCode] = useState("");
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null);
  const [claimedCode, setClaimedCode] = useState<string | null>(snapshot.claimedCode);
  const [isPending, startTransition] = useTransition();

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(snapshot.referralCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function handleClaim(event: React.FormEvent) {
    event.preventDefault();
    const normalized = claimCode.trim().toUpperCase();
    if (!normalized) {
      setClaimError("Enter your friend's referral code.");
      return;
    }
    setClaimError(null);
    setClaimSuccess(null);

    startTransition(async () => {
      const res = await claimReferralCodeAction({ referralCode: normalized });
      if (!res.ok) {
        setClaimError(res.error.message);
        return;
      }
      setClaimedCode(res.data.referralCode);
      setClaimSuccess(
        `Referral linked! Complete a paid order of at least ${formatInrFromPaise(snapshot.minQualifyingOrderPaise)} to unlock rewards.`
      );
      setClaimCode("");
      router.refresh();
    });
  }

  return (
    <Card data-testid="referral-card">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Gift aria-hidden="true" className="text-primary size-4" />
            <span>Refer &amp; Earn</span>
          </CardTitle>
          <Badge variant="accent" className="tabular-nums-currency">
            {formatInrFromPaise(snapshot.rewardPaise)} per friend
          </Badge>
        </div>
        <CardDescription>
          Share your code with friends. Once their first paid order over{" "}
          {formatInrFromPaise(snapshot.minQualifyingOrderPaise)} is delivered, you both unlock a{" "}
          {formatInrFromPaise(snapshot.rewardPaise)} single-use promo code!
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="bg-surface-muted border-border-subtle flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3.5 py-2.5">
          <div>
            <p className="text-text-secondary text-xs">Your Referral Code</p>
            <p className="text-text-primary font-mono text-base font-bold tracking-wider">
              {snapshot.referralCode}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => void handleCopy()}
            className="min-h-[var(--control-hit-size)] gap-1.5"
          >
            {copied ? (
              <Check aria-hidden="true" className="text-success size-4" />
            ) : (
              <Copy aria-hidden="true" className="size-4" />
            )}
            <span>{copied ? "Copied!" : "Copy Code"}</span>
          </Button>
        </div>

        <div className="text-text-secondary flex flex-wrap gap-4 text-xs font-medium">
          <span>Invited: {snapshot.totalInvitedCount}</span>
          <span>Rewarded: {snapshot.rewardedCount}</span>
        </div>

        {snapshot.earnedPromoCodes.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-text-primary text-xs font-semibold">Unlocked Reward Promos</p>
            <div className="flex flex-wrap gap-2">
              {snapshot.earnedPromoCodes.map((voucher) => (
                <Badge
                  key={voucher.code}
                  variant={
                    voucher.isActive && voucher.redemptionCount === 0 ? "success" : "neutral"
                  }
                  className="font-mono text-xs"
                >
                  {voucher.code} ({formatInrFromPaise(voucher.discountPaise)})
                </Badge>
              ))}
            </div>
          </div>
        ) : null}

        {claimSuccess ? (
          <div
            role="status"
            className="border-success/30 bg-success-bg text-success rounded-[var(--radius-sm)] border px-3 py-2 text-xs font-medium"
          >
            {claimSuccess}
          </div>
        ) : null}

        {claimedCode ? (
          <p className="text-text-secondary text-xs">
            Applied referral code: <span className="font-mono font-semibold">{claimedCode}</span> (
            {snapshot.claimedStatus ?? "pending"})
          </p>
        ) : (
          <form onSubmit={handleClaim} className="space-y-2 border-t pt-3">
            <label
              htmlFor="claim-referral-input"
              className="text-text-secondary block text-xs font-semibold"
            >
              Have a friend&apos;s referral code?
            </label>
            <div className="flex gap-2">
              <Input
                id="claim-referral-input"
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value.toUpperCase())}
                placeholder="Enter referral code"
                maxLength={32}
                className="uppercase"
              />
              <Button
                type="submit"
                variant="outline"
                size="md"
                disabled={isPending}
                className="min-h-[var(--control-hit-size)] shrink-0"
              >
                Claim
              </Button>
            </div>
            {claimError ? (
              <p role="alert" className="text-error text-xs font-medium">
                {claimError}
              </p>
            ) : null}
          </form>
        )}
      </CardContent>
    </Card>
  );
}
