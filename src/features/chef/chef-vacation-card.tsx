// src/features/chef/chef-vacation-card.tsx
// Chef leave planner inside /chef/profile that auto-extends active tiffins with 44px/48px controls.
"use client";

import { CalendarOff, CalendarPlus } from "lucide-react";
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
  Input,
  SubmitButton,
  toast,
} from "@/components/ui";
import { formatIstServiceDate } from "@/lib/utils/ist-format";
import {
  cancelChefVacationAction,
  scheduleChefVacationAction,
} from "@/server/actions/vacations.actions";

import type { ChefVacationPortalState, ChefVacationView } from "@/lib/domain/vacations.types";

export interface ChefVacationCardProps {
  readonly initialState: ChefVacationPortalState;
}

/** Lets home chefs schedule leave dates (`<= 30` days), auto-pausing & extending tiffins. */
export function ChefVacationCard({ initialState }: ChefVacationCardProps) {
  const router = useRouter();
  const [vacations, setVacations] = useState<readonly ChefVacationView[]>(initialState.vacations);
  const [startDate, setStartDate] = useState(initialState.todayIst);
  const [endDate, setEndDate] = useState(initialState.todayIst);
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  async function handleSchedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setIsSubmitting(true);

    try {
      const res = await scheduleChefVacationAction({
        startDate,
        endDate,
        ...(reason.trim().length > 0 ? { reason: reason.trim() } : {}),
      });
      if (!res.ok) {
        setFormError(res.error.message);
        toast.error(res.error.message);
        return;
      }

      setVacations((prev) => [res.data.vacation, ...prev]);
      setReason("");
      toast.success(
        res.data.extendedMealsTotal > 0
          ? `Leave scheduled. ${res.data.extendedMealsTotal} tiffin meal(s) extended across ${res.data.impactedSubscriptionsCount} subscriber(s).`
          : "Leave scheduled successfully."
      );
      router.refresh();
    } catch {
      setFormError("Unable to schedule kitchen leave right now.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCancelLeave(vacationId: string) {
    setCancellingId(vacationId);
    try {
      const res = await cancelChefVacationAction({ vacationId });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      setVacations((prev) =>
        prev.map((item) => (item.id === vacationId ? { ...item, status: "cancelled" } : item))
      );
      toast.success("Upcoming leave cancelled.");
      router.refresh();
    } catch {
      toast.error("Unable to cancel leave right now.");
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <Card>
      <CardHeader className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarOff aria-hidden="true" className="text-primary size-5" />
            <CardTitle className="text-lg">Kitchen Leave &amp; Tiffin Auto-Extension</CardTitle>
          </div>
          <Badge variant="neutral" className="tabular-nums">
            {String(initialState.activeSubscriptionsCount)} active tiffin(s)
          </Badge>
        </div>
        <CardDescription>
          Schedule closed dates up to 30 days. Active daily tiffin credits pause cleanly and extend
          automatically so subscribers never lose paid meals.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <form onSubmit={(e) => void handleSchedule(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="vacation-start-date"
                className="text-text-primary block text-sm font-medium"
              >
                Leave Start Date (IST)
              </label>
              <Input
                id="vacation-start-date"
                type="date"
                required
                min={initialState.todayIst}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-h-[44px]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="vacation-end-date"
                className="text-text-primary block text-sm font-medium"
              >
                Leave End Date (IST)
              </label>
              <Input
                id="vacation-end-date"
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="vacation-reason"
              className="text-text-primary block text-sm font-medium"
            >
              Note for Subscribers (Optional)
            </label>
            <Input
              id="vacation-reason"
              type="text"
              maxLength={240}
              placeholder="Family event or annual kitchen maintenance"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="min-h-[44px]"
            />
          </div>

          {formError ? (
            <p role="alert" className="text-error text-xs font-medium">
              {formError}
            </p>
          ) : null}

          <SubmitButton
            size="lg"
            isLoading={isSubmitting}
            loadingText="Scheduling leave…"
            className="min-h-[48px] w-full sm:w-auto"
          >
            <CalendarPlus aria-hidden="true" className="size-4" />
            <span>Schedule Leave &amp; Extend Tiffins</span>
          </SubmitButton>
        </form>

        {vacations.length > 0 ? (
          <div className="border-border-subtle space-y-2.5 border-t pt-4">
            <h3 className="text-text-primary text-sm font-semibold">Scheduled Leaves</h3>
            <ul className="space-y-2">
              {vacations.map((vac) => {
                const isFutureActive =
                  vac.status === "active" && vac.startDate > initialState.todayIst;
                return (
                  <li
                    key={vac.id}
                    className="border-border-subtle bg-surface-muted/40 flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-md)] border px-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-text-primary font-semibold">
                        {formatIstServiceDate(vac.startDate)} – {formatIstServiceDate(vac.endDate)}
                      </p>
                      {vac.reason ? (
                        <p className="text-text-secondary truncate text-xs">{vac.reason}</p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={vac.status === "active" ? "warning" : "neutral"}>
                        {vac.status === "active" ? "Active Leave" : "Cancelled"}
                      </Badge>
                      {isFutureActive ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          isLoading={cancellingId === vac.id}
                          onClick={() => void handleCancelLeave(vac.id)}
                          className="min-h-[44px]"
                        >
                          Cancel Leave
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
