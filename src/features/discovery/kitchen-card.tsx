// src/features/discovery/kitchen-card.tsx
// Reusable public kitchen discovery card presenting FSSAI status, acceptance state, and menu CTA.
import { ShieldCheck } from "lucide-react";
import Link from "next/link";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  StatusIndicator,
} from "@/components/ui";
import { routes } from "@/config/routes";

export interface PublicKitchenCardData {
  readonly id: string;
  readonly slug: string;
  readonly displayName: string;
  readonly description: string;
  readonly isAcceptingOrders: boolean;
  readonly fssaiNumber: string | null;
  readonly localityName?: string | undefined;
}

export interface KitchenCardProps {
  /** Approved kitchen summary row. */
  kitchen: PublicKitchenCardData;
}

/**
 * Displays an approved neighbourhood kitchen with clear FSSAI verification and live order status.
 */
export function KitchenCard({ kitchen }: KitchenCardProps) {
  return (
    <Card className="flex flex-col justify-between overflow-hidden">
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            {kitchen.localityName ? (
              <p className="text-text-secondary text-xs font-medium">{kitchen.localityName}</p>
            ) : null}
            <CardTitle className="truncate">{kitchen.displayName}</CardTitle>
          </div>
          <StatusIndicator
            label={kitchen.isAcceptingOrders ? "Accepting orders" : "Paused"}
            tone={kitchen.isAcceptingOrders ? "success" : "neutral"}
          />
        </div>
        <CardDescription className="line-clamp-3">{kitchen.description}</CardDescription>
      </CardHeader>

      <CardContent className="pt-0">
        {kitchen.fssaiNumber ? (
          <Badge variant="success" className="gap-1.5">
            <ShieldCheck aria-hidden="true" className="size-3.5" />
            <span>FSSAI verified</span>
          </Badge>
        ) : null}
      </CardContent>

      <CardFooter className="border-border-subtle bg-surface border-t pt-3">
        <Button asChild size="md" className="w-full">
          <Link href={routes.public.kitchen(kitchen.slug)}>View daily menu</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
