// src/features/chef/chef-verification-summary-card.tsx
// Consolidated /chef overview card surfacing verification badge state and PendingActionLink to /chef/profile.
import { AlertCircle, Clock, ShieldCheck } from "lucide-react";
import Image from "next/image";

import { VerifiedChefBadge } from "@/components/patterns";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PendingActionLink,
} from "@/components/ui";
import { routes } from "@/config/routes";

export interface ChefVerificationSummaryCardProps {
  readonly kitchenName: string;
  readonly isVerifiedChef: boolean;
  readonly coverImageUrl: string | null;
  readonly hasPendingRequest: boolean;
  readonly hasRejectedRequest: boolean;
  readonly isMissingDocs: boolean;
}

/** Displays live verification status, approved cover thumbnail, and 48px entry into `/chef/profile`. */
export function ChefVerificationSummaryCard({
  kitchenName,
  isVerifiedChef,
  coverImageUrl,
  hasPendingRequest,
  hasRejectedRequest,
  isMissingDocs,
}: ChefVerificationSummaryCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-lg">Profile, Docs &amp; Verification</CardTitle>
            {isVerifiedChef ? <VerifiedChefBadge size="md" /> : null}
            {hasPendingRequest ? (
              <Badge variant="warning" className="gap-1">
                <Clock aria-hidden="true" className="size-3" />
                <span>Pending Admin Review</span>
              </Badge>
            ) : hasRejectedRequest || isMissingDocs ? (
              <Badge variant="danger" className="gap-1">
                <AlertCircle aria-hidden="true" className="size-3" />
                <span>Action Needed</span>
              </Badge>
            ) : !isVerifiedChef ? (
              <Badge variant="info" className="gap-1">
                <ShieldCheck aria-hidden="true" className="size-3" />
                <span>Ready for Verification</span>
              </Badge>
            ) : null}
          </div>
          <CardDescription>
            Update personal verification details, Govt ID, FSSAI documents, and your kitchen
            workspace cover photo in one place.
          </CardDescription>
        </div>

        <Button asChild size="lg" className="min-h-[48px] w-full shrink-0 sm:w-auto">
          <PendingActionLink href={routes.chef.profile}>
            Manage Profile &amp; Docs
          </PendingActionLink>
        </Button>
      </CardHeader>

      {coverImageUrl ? (
        <CardContent className="flex items-center gap-3 pt-0 sm:px-6 sm:pb-6">
          <div className="border-border-subtle bg-surface-muted relative aspect-[16/9] w-28 shrink-0 overflow-hidden rounded-[var(--radius-md)] border">
            <Image
              unoptimized
              fill
              src={coverImageUrl}
              alt={`${kitchenName} workspace cover photo`}
              sizes="112px"
              className="object-cover"
            />
          </div>
          <p className="text-text-secondary text-xs leading-relaxed">
            Live storefront kitchen photo approved. Upload a replacement anytime via Manage Profile
            &amp; Docs.
          </p>
        </CardContent>
      ) : null}
    </Card>
  );
}
