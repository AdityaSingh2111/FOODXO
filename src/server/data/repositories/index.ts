// src/server/data/repositories/index.ts
// Authoritative barrel export for all typed server-only data repositories.
import "server-only";

export {
  createMenuScheduleWithItems,
  getPublishedSchedulesByKitchen,
  getScheduleWithItems,
  listKitchenMenuItems,
  listPublishedSchedulesWithItemsByKitchen,
  upsertMenuItem,
} from "./catalog.repo";
export type {
  CreateMenuScheduleInput,
  CreateScheduleItemInput,
  CreatedScheduleWithItems,
  ScheduleItemWithMenuItem,
  ScheduleWithItems,
  UpsertMenuItemInput,
} from "./catalog.repo";

export {
  createAddress,
  deleteAddress,
  getProfileById,
  listAddresses,
  updateAddress,
  updateOwnProfile,
} from "./identity.repo";
export type {
  CreateAddressInput,
  UpdateAddressInput,
  UpdateOwnProfileInput,
} from "./identity.repo";

export {
  getApprovedKitchenById,
  getKitchenByOwnerId,
  getKitchenBySlug,
  listActiveKitchensByLocality,
  listApprovedKitchens,
  listChefDocuments,
  updateKitchenOperationalStatus,
} from "./kitchens.repo";

export { getLocalityById, getLocalityBySlug, listActiveLocalities } from "./localities.repo";

export {
  claimOutboxNotifications,
  getAllRuntimeConfigs,
  getPendingOutboxNotifications,
  getPublicRuntimeConfigs,
  insertAuditLog,
  markOutboxNotificationFailed,
  markOutboxNotificationRetry,
  markOutboxNotificationSent,
  upsertRuntimeConfig,
} from "./operations.repo";
export type { InsertAuditLogInput, UpsertRuntimeConfigInput } from "./operations.repo";

export {
  expireUnpaidOrdersRpc,
  getOrderByIdWithItems,
  listCustomerOrders,
  listCustomerOrderSummaries,
  listKitchenOrders,
  listKitchenOrderSummaries,
  listOrderStatusHistory,
  reserveAndCreateOrder,
  transitionOrderStatus,
} from "./orders.repo";
export type {
  CustomerOrderSummaryRow,
  ExpireUnpaidOrdersResult,
  KitchenOrderSummaryRow,
  OrderWithItems,
  ReserveAndCreateOrderInput,
  ReserveAndCreateOrderResult,
  ReserveOrderItemInput,
  TransitionOrderStatusInput,
  TransitionOrderStatusResult,
} from "./orders.repo";

export {
  getPaymentByOrderId,
  listPendingManualUpiPayments,
  listPendingManualUpiPaymentsWithOrders,
  submitManualUpiUtr,
  verifyManualUpiPayment,
} from "./payments.repo";
export type {
  PendingManualUpiPaymentWithOrder,
  SubmitManualUpiUtrInput,
  SubmitManualUpiUtrResult,
  VerifyManualUpiPaymentInput,
  VerifyManualUpiPaymentResult,
} from "./payments.repo";

export {
  listPendingManualRefunds,
  listPendingManualRefundsWithOrders,
  listRefundsByOrderId,
  manageManualRefund,
} from "./refunds.repo";
export type {
  ManageManualRefundInput,
  ManageManualRefundResult,
  PendingManualRefundWithOrder,
} from "./refunds.repo";
