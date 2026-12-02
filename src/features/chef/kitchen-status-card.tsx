// src/features/chef/kitchen-status-card.tsx
// Interactive kitchen operational status overview and order-acceptance Switch for home chefs.
"use client";

import { CalendarClock, ClipboardList, ShieldCheck, ShoppingBag, Utensils } from "lucide-react";
import Link from "next/link";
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
  StatusIndicator,
  Switch,
  toast,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { toggleKitchenAcceptingOrdersAction } from "@/server/actions/catalog.actions";

export interface KitchenStatusCardProps {
  readonly displayName: string;
  readonly slug: string;
  readonly approvalStatus: string;
  readonly fssaiNumber: string | null;
  readonly initialAcceptingOrders: boolean;
  readonly activeSchedulesCount: number;
  readonly pendingPlacedOrdersCount: number;
}

/**
 * Displays chef kitchen operational metrics, live accepting-orders Switch toggle,
 * and 48px primary touch shortcuts to Menu, Schedules, and Orders.
 */
export function KitchenStatusCard({
  displayName,
  slug,
  approvalStatus,
  fssaiNumber,
  initialAcceptingOrders,
  activeSchedulesCount,
  pendingPlacedOrdersCount,
}: KitchenStatusCardProps) {
  const router = useRouter();
  const [acceptingOrders, setAcceptingOrders] = useState(initialAcceptingOrders);
  const [isToggling, setIsToggling] = useState(false);

  async function handleToggle(checked: boolean) {
    setIsToggling(true);
    setAcceptingOrders(checked);

    try {
      const result = await toggleKitchenAcceptingOrdersAction(checked);
      if (!result.ok) {
        setAcceptingOrders(!checked);
        toast.error(result.error.message);
        return;
      }

      setAcceptingOrders(result.data.is_accepting_orders);
      toast.success(
        result.data.is_accepting_orders
          ? "Kitchen is now accepting orders."
          : "Incoming orders paused for your kitchen."
      );
      router.refresh();
    } catch {
      setAcceptingOrders(!checked);
      toast.error("Unable to update kitchen acceptance status.");
    } finally {
      setIsToggling(false);
    }
  }

  const isApproved = approvalStatus === "approved";

  return (
    <div className="space-y-4 sm:space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 p-4 sm:gap-4 sm:p-6">
          <div className="space-y-1">
            <CardTitle className="text-xl sm:text-2xl">{displayName}</CardTitle>
            <CardDescription className="hidden sm:block">
              Toggle incoming pre-orders cleanly and monitor verification status.
            </CardDescription>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <StatusIndicator
                label={isApproved ? "Approved kitchen" : approvalStatus}
                tone={isApproved ? "success" : "warning"}
              />
              {fssaiNumber ? (
                <Badge variant="success" className="gap-1">
                  <ShieldCheck aria-hidden="true" className="size-3.5" />
                  <span>FSSAI: {fssaiNumber}</span>
                </Badge>
              ) : null}
            </div>
          </div>

          <div className="border-border-subtle bg-surface flex min-h-[48px] items-center gap-3 rounded-[var(--radius-lg)] border px-4 py-2.5">
            <label
              htmlFor="chef-accepting-orders"
              className="text-text-primary cursor-pointer text-sm font-semibold"
            >
              {acceptingOrders ? "Accepting orders" : "Paused"}
            </label>
            <Switch
              id="chef-accepting-orders"
              checked={acceptingOrders}
              disabled={!isApproved || isToggling}
              onCheckedChange={(checked) => {
                void handleToggle(checked);
              }}
            />
          </div>
        </CardHeader>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
        <Card>
          <CardHeader className="p-4 sm:p-6">
            <CardDescription>Published active schedules</CardDescription>
            <CardTitle className="tabular-nums-currency text-2xl sm:text-3xl">
              {activeSchedulesCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="hidden lg:block">
            <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
              <Link href={routes.chef.schedules}>
                <CalendarClock aria-hidden="true" className="size-4" />
                <span>Manage schedules</span>
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-2 sm:p-6">
            <CardDescription>New orders awaiting kitchen acceptance</CardDescription>
            <CardTitle className="tabular-nums-currency text-2xl sm:text-3xl">
              {pendingPlacedOrdersCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-2 sm:p-6 sm:pt-0">
            <Button asChild size="lg" className="min-h-[48px] w-full sm:w-auto">
              <Link href={routes.chef.orders}>
                <ShoppingBag aria-hidden="true" className="size-4" />
                <span>Open order queue</span>
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg" variant="secondary" className="hidden lg:inline-flex">
          <Link href={routes.chef.prep}>
            <ClipboardList aria-hidden="true" className="size-4" />
            <span>Open Daily Prep Sheet</span>
          </Link>
        </Button>
        <Button asChild variant="outline" size="lg" className="hidden lg:inline-flex">
          <Link href={routes.chef.menu}>
            <Utensils aria-hidden="true" className="size-4" />
            <span>Manage dish catalog</span>
          </Link>
        </Button>
        <Button asChild variant="ghost" size="lg">
          <Link href={routes.public.kitchen(slug)}>Preview public kitchen page</Link>
        </Button>
      </div>
    </div>
  );
}
