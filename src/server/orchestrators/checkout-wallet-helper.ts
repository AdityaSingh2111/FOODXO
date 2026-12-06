// src/server/orchestrators/checkout-wallet-helper.ts
// Post-order wallet credit application and 100%-credit instant settlement notification dispatch.
import "server-only";

import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { formatInrFromPaise } from "@/lib/utils/money";
import { getKitchenOwnerProfileId } from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { scheduleAfterTask } from "@/server/domains/notifications/after-flush";
import { tryDispatchNotification } from "@/server/domains/notifications/notification-bus.service";
import { applyWalletCreditsToCheckoutOrder } from "@/server/domains/payments/wallet.service";

export interface CheckoutWalletOutcome {
  readonly walletAppliedPaise: number;
  readonly netPayablePaise: number;
  readonly orderPlacedImmediately: boolean;
}

/** Applies customer wallet credits after order creation when `useWalletCredits` is enabled. */
export async function applyCheckoutWalletCreditsIfRequested(input: {
  readonly orderId: string;
  readonly actorUserId: string;
  readonly grandTotalPaise: number;
  readonly useWalletCredits?: boolean | undefined;
  readonly idempotentReplay: boolean;
}): Promise<CheckoutWalletOutcome> {
  if (!input.useWalletCredits || input.idempotentReplay) {
    return {
      walletAppliedPaise: 0,
      netPayablePaise: input.grandTotalPaise,
      orderPlacedImmediately: false,
    };
  }

  const applied = await applyWalletCreditsToCheckoutOrder({
    orderId: input.orderId,
    userId: input.actorUserId,
  });

  return {
    walletAppliedPaise: applied.appliedPaise,
    netPayablePaise: applied.netPayablePaise,
    orderPlacedImmediately: applied.settledByWallet,
  };
}

/** Dispatches confirmation notifications for 100%-wallet orders or payment-pending reminders. */
export async function dispatchCheckoutPlacementNotifications(input: {
  readonly idempotentReplay: boolean;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly kitchenId: string;
  readonly kitchenDisplayName: string;
  readonly actorUserId: string;
  readonly grandTotalPaise: number;
  readonly walletOutcome: CheckoutWalletOutcome;
}): Promise<void> {
  if (input.idempotentReplay) return;

  if (input.walletOutcome.orderPlacedImmediately) {
    scheduleAfterTask(async () => {
      const svc = createServiceRoleClient();
      const chefOwner = await getKitchenOwnerProfileId(svc, input.kitchenId).catch(() => null);
      const chefUserId = chefOwner?.ownerProfileId ?? null;
      await Promise.allSettled([
        tryDispatchNotification(
          {
            userId: input.actorUserId,
            category: "order",
            title: `Order confirmed — ${input.orderNumber}`,
            body: `Your order ${input.orderNumber} from ${input.kitchenDisplayName} is placed using ${brandConfig.name} Credits.`,
            actionUrl: routes.customer.orderDetail(input.orderId),
            dedupeKey: `order:${input.orderId}:wallet_placed`,
            metadata: {
              order_id: input.orderId,
              order_number: input.orderNumber,
              amount_paise: input.grandTotalPaise,
              wallet_applied_paise: input.walletOutcome.walletAppliedPaise,
            },
            sendEmail: true,
            emailTemplateKey: "order_wallet_confirmed",
            mandatoryTransactional: true,
          },
          { serviceClient: svc }
        ),
        ...(chefUserId
          ? [
              tryDispatchNotification(
                {
                  userId: chefUserId,
                  category: "order",
                  title: `New order received — ${input.orderNumber}`,
                  body: `${input.orderNumber} (${formatInrFromPaise(input.grandTotalPaise)}) is paid and ready for confirmation.`,
                  actionUrl: routes.chef.orders,
                  dedupeKey: `chef:order:${input.orderId}:wallet_placed`,
                  metadata: {
                    order_id: input.orderId,
                    order_number: input.orderNumber,
                    amount_paise: input.grandTotalPaise,
                  },
                },
                { serviceClient: svc }
              ),
            ]
          : []),
      ]);
    });
    return;
  }

  const pendingMsg =
    input.walletOutcome.walletAppliedPaise > 0
      ? `Your order ${input.orderNumber} from ${input.kitchenDisplayName} is reserved with ${formatInrFromPaise(input.walletOutcome.walletAppliedPaise)} in ${brandConfig.name} Credits. Pay remaining ${formatInrFromPaise(input.walletOutcome.netPayablePaise)} before expiry.`
      : `Your order ${input.orderNumber} from ${input.kitchenDisplayName} is reserved. Complete UPI payment before expiry.`;

  await tryDispatchNotification({
    userId: input.actorUserId,
    category: "order",
    title: `Payment pending — ${input.orderNumber}`,
    body: pendingMsg,
    actionUrl: routes.customer.orderDetail(input.orderId),
    dedupeKey: `order:${input.orderId}:placed`,
    metadata: {
      order_id: input.orderId,
      order_number: input.orderNumber,
      amount_paise: input.grandTotalPaise,
      net_payable_paise: input.walletOutcome.netPayablePaise,
    },
    sendEmail: false,
  });
}

/** Applies optional wallet credits and dispatches matching checkout notifications cleanly. */
export async function finalizeCheckoutWalletAndNotifications(input: {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly kitchenId: string;
  readonly kitchenDisplayName: string;
  readonly actorUserId: string;
  readonly grandTotalPaise: number;
  readonly useWalletCredits?: boolean | undefined;
  readonly idempotentReplay: boolean;
}): Promise<CheckoutWalletOutcome> {
  const walletOutcome = await applyCheckoutWalletCreditsIfRequested(input);
  await dispatchCheckoutPlacementNotifications({ ...input, walletOutcome });
  return walletOutcome;
}
