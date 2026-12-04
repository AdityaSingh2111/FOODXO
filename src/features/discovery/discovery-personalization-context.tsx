// src/features/discovery/discovery-personalization-context.tsx
// Client personalization store hydrated incrementally when Suspense boundaries stream signed-in state.
"use client";

import { createContext, useContext, useEffect, useState } from "react";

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

interface ContextValue {
  readonly state: DiscoveryPersonalizationState;
  readonly setState: React.Dispatch<React.SetStateAction<DiscoveryPersonalizationState>>;
}

const DiscoveryPersonalizationContext = createContext<ContextValue | null>(null);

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

  return (
    <DiscoveryPersonalizationContext.Provider value={{ state, setState }}>
      {children}
    </DiscoveryPersonalizationContext.Provider>
  );
}

/** Hydrates personalized customer flags on mount once a streamed `<Suspense>` payload arrives. */
export function DiscoveryPersonalizationHydrator({
  value,
}: {
  readonly value: Omit<DiscoveryPersonalizationState, "hydrated">;
}) {
  const ctx = useContext(DiscoveryPersonalizationContext);
  useEffect(() => {
    if (!ctx) return;
    ctx.setState({ ...value, hydrated: true });
  }, [ctx, value]);
  return null;
}

/** Reads streamed personalization state when mounted inside `DiscoveryPersonalizationProvider`. */
export function useOptionalDiscoveryPersonalization(): DiscoveryPersonalizationState | null {
  const ctx = useContext(DiscoveryPersonalizationContext);
  return ctx ? ctx.state : null;
}
