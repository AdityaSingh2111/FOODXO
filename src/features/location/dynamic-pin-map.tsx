// src/features/location/dynamic-pin-map.tsx
// Client-only dynamic boundary preventing Leaflet from executing during SSR.
"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui";

export const DynamicPinMap = dynamic(
  () => import("./leaflet-pin-map").then((mod) => mod.LeafletPinMap),
  {
    ssr: false,
    loading: () => <Skeleton className="h-48 w-full rounded-[var(--radius-lg)] sm:h-56" />,
  }
);
