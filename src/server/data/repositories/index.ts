// src/server/data/repositories/index.ts
// Authoritative barrel export for all typed server-only data repositories.
import "server-only";

export {
  createMenuScheduleWithItems,
  getPublishedSchedulesByKitchen,
  getScheduleWithItems,
  listKitchenMenuItems,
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
  getKitchenByOwnerId,
  getKitchenBySlug,
  listActiveKitchensByLocality,
  listChefDocuments,
  updateKitchenOperationalStatus,
} from "./kitchens.repo";

export { getLocalityById, getLocalityBySlug, listActiveLocalities } from "./localities.repo";

export {
  getAllRuntimeConfigs,
  getPendingOutboxNotifications,
  getPublicRuntimeConfigs,
  insertAuditLog,
  upsertRuntimeConfig,
} from "./operations.repo";
export type { InsertAuditLogInput, UpsertRuntimeConfigInput } from "./operations.repo";

export {
  getOrderByIdWithItems,
  listCustomerOrders,
  listKitchenOrders,
  reserveAndCreateOrder,
  transitionOrderStatus,
} from "./orders.repo";
export type {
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
  submitManualUpiUtr,
  verifyManualUpiPayment,
} from "./payments.repo";
export type {
  SubmitManualUpiUtrInput,
  SubmitManualUpiUtrResult,
  VerifyManualUpiPaymentInput,
  VerifyManualUpiPaymentResult,
} from "./payments.repo";

export { listPendingManualRefunds, listRefundsByOrderId, manageManualRefund } from "./refunds.repo";
export type { ManageManualRefundInput, ManageManualRefundResult } from "./refunds.repo";
