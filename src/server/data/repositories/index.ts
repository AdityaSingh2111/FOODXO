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
  batchLoadKitchenDiscoveryEnrichments,
  listUpcomingPublishedScheduleCutoffs,
} from "./catalog-discovery.repo";
export type {
  KitchenDiscoveryEnrichment,
  PublicKitchenScheduleCutoffRow,
} from "./catalog-discovery.repo";

export {
  claimIdempotencyKeyRpc,
  completeIdempotencyKeyRpc,
  releaseIdempotencyKeyRpc,
  withServerIdempotency,
} from "./idempotency.repo";
export type { ClaimIdempotencyResult, WithServerIdempotencyOptions } from "./idempotency.repo";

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
  getKitchenOwnerProfileId,
  listActiveKitchensByLocality,
  listApprovedKitchens,
  listChefDocuments,
  updateKitchenCoverImageUrl,
  updateKitchenOperationalStatus,
} from "./kitchens.repo";

export {
  createLocality,
  getLocalityById,
  getLocalityBySlug,
  listActiveLocalities,
  listAllLocalities,
  setLocalityActive,
  updateLocality,
} from "./localities.repo";
export type {
  CreateLocalityRepoInput,
  SetLocalityActiveRepoInput,
  UpdateLocalityRepoInput,
} from "./localities.repo";

export {
  hasLocationDemandWaitlistRequest,
  insertLocationDemandWaitlist,
  listNearbyActiveKitchens,
} from "./location.repo";
export type { InsertLocationWaitlistInput, NearbyActiveKitchenRow } from "./location.repo";

export {
  countUserUnreadNotifications,
  enqueueEmailOutboxJob,
  getNotificationPreferencesByUserId,
  listActiveAdminUserIds,
  listUserNotifications,
  markAllNotificationsReadRpc,
  markNotificationReadRpc,
  upsertInAppNotification,
} from "./notifications.repo";
export type { EnqueueEmailOutboxInput, UpsertNotificationInput } from "./notifications.repo";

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
  listKitchenOrders,
  listKitchenOrderSummaries,
  listOrderStatusHistory,
  reserveAndCreateOrder,
  transitionOrderStatus,
} from "./orders.repo";
export type {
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
  ACTIVE_CUSTOMER_ORDER_STATUSES,
  getLatestCustomerActiveOrderSummary,
  listCustomerOrderSummaries,
} from "./orders-customer.repo";
export type {
  CustomerActiveOrderSummaryRow,
  CustomerOrderSummaryRow,
} from "./orders-customer.repo";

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

export {
  createTiffinSubscriptionRpc,
  getMealDayNotificationContext,
  getSubscriptionDetailById,
  listActiveTiffinPlansByKitchen,
  listPendingSubscriptionPayments,
  listSubscriptionsByCustomer,
  submitSubscriptionUtrRpc,
  toggleSubscriptionMealSkipRpc,
  verifySubscriptionPaymentRpc,
} from "./subscriptions.repo";
export type {
  CreateSubscriptionRpcResult,
  PendingAdminSubscriptionRow,
  SubmitSubscriptionUtrRpcResult,
  SubscriptionDetailRow,
  SubscriptionListRow,
  SubscriptionMealDayRow,
  SubscriptionRow,
  TiffinPlanRow,
  ToggleMealSkipRpcResult,
  VerifySubscriptionPaymentRpcResult,
} from "./subscriptions.repo";

export {
  getChefApplicationByUserId,
  getOwnedKitchenSummaryByUserId,
  listChefPrepSingleOrdersForDate,
  listChefPrepSubscriptionMealsRpc,
  markSubscriptionMealDeliveredRpc,
  reviewChefApplicationRpc,
  upsertAndSubmitChefApplicationRpc,
} from "./partner.repo";
export type {
  ChefApplicationRow,
  ChefPrepSingleOrderRow,
  ChefPrepSubscriptionMealRow,
  MarkMealDeliveredRpcResult,
  OwnedKitchenSummaryRow,
  ReviewChefApplicationRpcResult,
  UpsertChefApplicationRpcResult,
} from "./partner.repo";

export {
  getAdminChefApplicationKycMeta,
  getAdminChefApplicationSummaryById,
  getAdminDailyOpsSummary,
  listAdminChefApplications,
  listAdminLocationDemandWaitlist,
} from "./admin-ops.repo";
export type {
  AdminChefApplicationJoinedRow,
  AdminDailyOpsSummaryRow,
  DemandWaitlistRow,
} from "./admin-ops.repo";

export {
  cancelTiffinSubscriptionAdminRpc,
  listAdminCancellableSubscriptionsRepo,
} from "./admin-subscription-refunds.repo";
export type {
  AdminCancellableSubscriptionRow,
  CancelSubscriptionAdminRpcResult,
} from "./admin-subscription-refunds.repo";
export {
  getChefPrivateProfileByUserId,
  getChefVerificationRequestById,
  getKitchenSlugById,
  listChefVerificationRequestsByKitchen,
  listPendingAdminVerificationRequests,
  reviewChefVerificationRequestRpc,
  upsertPendingChefVerificationRequest,
} from "./chef-verification.repo";
export type {
  AdminChefVerificationJoinedRow,
  ChefPrivateProfileRow,
  ChefVerificationRequestRow,
  ReviewVerificationRpcResult,
  UpsertPendingChefVerificationInput,
} from "./chef-verification.repo";
