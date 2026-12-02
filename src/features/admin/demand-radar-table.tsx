// src/features/admin/demand-radar-table.tsx
// Responsive Unserviceable-Area GPS Demand Radar table and mobile stacked cards for Admin Ops.
import { ExternalLink, MapPin } from "lucide-react";

import { Badge, Button, Card, CardContent, CardHeader, EmptyState } from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils/ist-format";

import type { DemandRadarReportView } from "./admin-ops.types";

export interface DemandRadarTableProps {
  readonly report: DemandRadarReportView;
}

function buildOsmUrl(lat: number, lng: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=15/${lat}/${lng}`;
}

/** Displays unserviceable-area GPS demand clusters ranked by request count with OpenStreetMap links. */
export function DemandRadarTable({ report }: DemandRadarTableProps) {
  return (
    <div className="space-y-3 sm:space-y-6">
      <header className="space-y-0.5 sm:space-y-1">
        <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
          GPS Demand Radar
        </h1>
        <p className="text-text-secondary hidden text-sm sm:block">
          Unserviceable-area waitlist clusters aggregated from customer GPS pins to guide new home
          chef recruitment.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
        <Card>
          <CardHeader className="p-3 pb-1 sm:p-6 sm:pb-1">
            <p className="text-text-secondary text-xs font-medium">Total Unserved Pings</p>
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            <p className="font-display text-text-primary text-xl font-bold tabular-nums sm:text-2xl">
              {report.totalPings}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-3 pb-1 sm:p-6 sm:pb-1">
            <p className="text-text-secondary text-xs font-medium">Unique Requested Areas</p>
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            <p className="font-display text-text-primary text-xl font-bold tabular-nums sm:text-2xl">
              {report.uniqueAreas}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-3 pb-1 sm:p-6 sm:pb-1">
            <p className="text-text-secondary text-xs font-medium">Top Requested Area</p>
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            <p className="font-display text-text-primary truncate text-base font-bold sm:text-lg">
              {report.topAreaLabel ?? "No requests yet"}
            </p>
          </CardContent>
        </Card>
      </div>

      {report.areas.length === 0 ? (
        <EmptyState
          icon={<MapPin className="size-5" />}
          title="No unserved waitlist pings yet"
          description="When customers submit demand requests outside active kitchen delivery radii, clusters appear here."
        />
      ) : (
        <>
          <div className="border-border-subtle bg-surface hidden overflow-x-auto rounded-[var(--card-radius)] border md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-border-subtle bg-surface-muted text-text-secondary border-b text-xs uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Area
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    PIN Code
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Requests
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Unique Contacts
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Latest Ping
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Map Link
                  </th>
                </tr>
              </thead>
              <tbody className="divide-border-subtle divide-y">
                {report.areas.map((area) => (
                  <tr key={area.key} className="hover:bg-surface-muted/50">
                    <td className="text-text-primary px-4 py-3 font-medium">{area.areaLabel}</td>
                    <td className="text-text-secondary px-4 py-3 font-mono text-xs">
                      {area.postalCode ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="accent">{area.requestCount}</Badge>
                    </td>
                    <td className="text-text-primary px-4 py-3 tabular-nums">
                      {area.uniqueContacts}
                    </td>
                    <td className="text-text-secondary px-4 py-3 text-xs">
                      {formatIstDateTime(area.latestRequestedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild variant="outline" size="md">
                        <a
                          href={buildOsmUrl(area.avgLat, area.avgLng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${area.areaLabel} on OpenStreetMap`}
                        >
                          <span>View Map</span>
                          <ExternalLink aria-hidden="true" className="size-3.5" />
                        </a>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            {report.areas.map((area) => (
              <Card key={area.key}>
                <CardContent className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-text-primary text-sm font-bold">{area.areaLabel}</p>
                      <p className="text-text-secondary text-xs">
                        PIN: <span className="font-mono">{area.postalCode ?? "—"}</span> ·{" "}
                        {area.uniqueContacts} unique contacts
                      </p>
                    </div>
                    <Badge variant="accent">{area.requestCount} requests</Badge>
                  </div>
                  <p className="text-text-tertiary text-xs">
                    Latest: {formatIstDateTime(area.latestRequestedAt)}
                  </p>
                  <Button asChild variant="outline" size="md" className="w-full">
                    <a
                      href={buildOsmUrl(area.avgLat, area.avgLng)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MapPin aria-hidden="true" className="size-4" />
                      <span>Open on OpenStreetMap</span>
                      <ExternalLink aria-hidden="true" className="size-3.5" />
                    </a>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
