// src/lib/domain/public-shell.types.ts
// Pure client-safe contracts shared between Static/ISR shell hydrators and /api/navigation|kitchens endpoints.

import type { OrderStatus } from "@/lib/domain/state-machines";

export type PublicShellAccountRole = "customer" | "chef" | "admin";

export interface PublicShellActiveOrderSummary {
  readonly id: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
  readonly kitchenName: string;
  readonly totalPaise: number;
}

export interface NavigationSessionResponse {
  readonly authenticated: boolean;
  readonly userId: string | null;
  readonly userName: string | null;
  readonly userEmail: string | null;
  readonly roles: readonly PublicShellAccountRole[];
  readonly activeOrder: PublicShellActiveOrderSummary | null;
}

export interface PublicCustomerAddressOption {
  readonly id: string;
  readonly localityId: string;
  readonly label: string;
  readonly line1: string;
  readonly pincode: string;
  readonly isDefault: boolean;
}

export interface StorefrontPersonalizationPayload {
  readonly isAuthenticated: boolean;
  readonly favoriteKitchenIds: readonly string[];
  readonly canChefReply: boolean;
  readonly customerAddresses: readonly PublicCustomerAddressOption[];
}
