// src/features/navigation/header-ui-context.tsx
// Lightweight client context sharing header scroll-collapse and mobile-sheet state without pulling auth bundles.
"use client";

import { createContext, useContext } from "react";

export interface HeaderUiState {
  readonly collapsed: boolean;
  readonly accountOpen: boolean;
  readonly onAccountOpenChange: (open: boolean) => void;
}

const HeaderUiContext = createContext<HeaderUiState>({
  collapsed: false,
  accountOpen: false,
  onAccountOpenChange: () => {},
});

/** Exposes reactive scroll-collapse and mobile-sheet open state to streamed auth clusters. */
export const HeaderUiProvider = HeaderUiContext.Provider;

/** Reads shared header scroll-collapse and account-sheet state inside streamed auth clusters. */
export function useHeaderUi(): HeaderUiState {
  return useContext(HeaderUiContext);
}
