// src/features/discovery/discovery-personalization-context.tsx
// Client personalization store hydrated safely without re-render loops when Suspense streams signed-in state.
"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

import type { CustomerAddressOption } from "@/features/subscriptions/types";

export interface DiscoveryPersonalizationState {
  readonly hydrated: boolean;
  readonly isAuthenticated: boolean;
  readonly favoriteKitchenIds: readonly string[];
  readonly canChefReply: boolean;
  readonly customerAddresses: readonly CustomerAddressOption[];
}

const DEFAULT_STATE: DiscoveryPersonalizationState = {
  hydrated: false,
  isAuthenticated: false,
  favoriteKitchenIds: [],
  canChefReply: false,
  customerAddresses: [],
};

const DiscoveryPersonalizationStateContext = createContext<DiscoveryPersonalizationState | null>(
  null
);
const DiscoveryPersonalizationUpdaterContext = createContext<React.Dispatch<
  React.SetStateAction<DiscoveryPersonalizationState>
> | null>(null);

function areStringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function areAddressesEqual(
  a: readonly CustomerAddressOption[],
  b: readonly CustomerAddressOption[]
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (
      !left ||
      !right ||
      left.id !== right.id ||
      left.localityId !== right.localityId ||
      left.label !== right.label ||
      left.line1 !== right.line1 ||
      left.pincode !== right.pincode ||
      left.isDefault !== right.isDefault
    ) {
      return false;
    }
  }
  return true;
}

function isSamePersonalization(
  prev: DiscoveryPersonalizationState,
  next: DiscoveryPersonalizationState
): boolean {
  return (
    prev.hydrated === next.hydrated &&
    prev.isAuthenticated === next.isAuthenticated &&
    prev.canChefReply === next.canChefReply &&
    areStringArraysEqual(prev.favoriteKitchenIds, next.favoriteKitchenIds) &&
    areAddressesEqual(prev.customerAddresses, next.customerAddresses)
  );
}

/** Provides non-blocking default public state before streamed customer preferences hydrate. */
export function DiscoveryPersonalizationProvider({
  initialState,
  children,
}: {
  readonly initialState?: Partial<DiscoveryPersonalizationState> | undefined;
  readonly children: React.ReactNode;
}) {
  const [state, setState] = useState<DiscoveryPersonalizationState>(() => ({
    ...DEFAULT_STATE,
    ...initialState,
  }));

  const memoizedState = useMemo(() => state, [state]);

  return (
    <DiscoveryPersonalizationUpdaterContext.Provider value={setState}>
      <DiscoveryPersonalizationStateContext.Provider value={memoizedState}>
        {children}
      </DiscoveryPersonalizationStateContext.Provider>
    </DiscoveryPersonalizationUpdaterContext.Provider>
  );
}

/** Hydrates personalized customer flags on mount once a streamed `<Suspense>` payload arrives. */
export function DiscoveryPersonalizationHydrator({
  value,
}: {
  readonly value: Omit<DiscoveryPersonalizationState, "hydrated">;
}) {
  // Subscribe only to the stable React dispatcher so state updates never re-trigger this hydrator.
  const setState = useContext(DiscoveryPersonalizationUpdaterContext);
  const { isAuthenticated, favoriteKitchenIds, canChefReply, customerAddresses } = value;

  useEffect(() => {
    if (!setState) return;
    const nextState: DiscoveryPersonalizationState = {
      isAuthenticated,
      favoriteKitchenIds,
      canChefReply,
      customerAddresses,
      hydrated: true,
    };
    setState((prev) => (isSamePersonalization(prev, nextState) ? prev : nextState));
  }, [setState, isAuthenticated, favoriteKitchenIds, canChefReply, customerAddresses]);

  return null;
}

/** Reads streamed personalization state when mounted inside `DiscoveryPersonalizationProvider`. */
export function useOptionalDiscoveryPersonalization(): DiscoveryPersonalizationState | null {
  return useContext(DiscoveryPersonalizationStateContext);
}
