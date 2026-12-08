// src/server/data/repositories/index.ts
// Authoritative barrel export for all typed server-only data repositories.
import "server-only";

export * from "./catalog.repo";
export * from "./catalog-discovery.repo";

export {
  claimIdempotencyKeyRpc,
  completeIdempotencyKeyRpc,
  releaseIdempotencyKeyRpc,
  withServerIdempotency,
} from "./idempotency.repo";
export type { ClaimIdempotencyResult, WithServerIdempotencyOptions } from "./idempotency.repo";

export * from "./identity.repo";
export * from "./delivery.repo";
export * from "./vacations.helpers";
export * from "./vacations.repo";
export * from "./dpdp.repo";
export * from "./broadcasts.repo";

export {
  getApprovedKitchenById,
  getKitchenByOwnerId,
  getKitchenBySlug,
  getKitchenOwnerProfileId,
  getKitchenPublicInvoiceProfile,
  listActiveKitchensByLocality,
  listApprovedKitchens,
  listChefDocuments,
  updateKitchenCoverImageUrl,
  updateKitchenOperationalStatus,
} from "./kitchens.repo";
export type { PublicKitchenRow } from "./kitchens.repo";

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
  countDemandWaitlistForArea,
  hasLocationDemandWaitlistRequest,
  insertLocationDemandWaitlist,
  listNearbyActiveKitchens,
} from "./location.repo";
export type { InsertLocationWaitlistInput, NearbyActiveKitchenRow } from "./location.repo";

export {
  claimPushDispatchDedupe,
  countUserUnreadNotifications,
  enqueueEmailOutboxJob,
  getNotificationPreferencesByUserId,
  listActiveAdminUserIds,
  listUserNotifications,
  markAllNotificationsReadRpc,
  markNotificationReadRpc,
  upsertInAppNotification,
} from "./notifications.repo";
export type {
  EnqueueEmailOutboxInput,
  NotificationSummaryRow,
  UpsertNotificationInput,
} from "./notifications.repo";
export * from "./push-subscriptions.repo";

export {
  claimOutboxNotifications,
  getAllRuntimeConfigs,
  getPendingOutboxNotifications,
  getPublicRuntimeConfigs,
  insertAuditLog,
  markOutboxNotificationFailed,
  markOutboxNotificationRetry,
  markOutboxNotificationSent,
  resetFailedOutboxNotificationRepo,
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

export * from "./refunds.repo";
export * from "./refunds-claim.repo";
export * from "./refunds-clawback.repo";
export * from "./refunds-context.repo";
export * from "./refunds-gateway.repo";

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

export * from "./chef-overview.repo";
export * from "./payouts-queries.repo";
export * from "./payouts.repo";
export * from "./razorpay-rpc.repo";
export * from "./razorpay.repo";
export * from "./refunds-claim.repo";
export * from "./refunds-clawback.repo";
export * from "./refunds-context.repo";
export * from "./refunds-gateway.repo";
export * from "./sla.repo";
export * from "./failed-outbox.repo";
export * from "./support-queries.repo";
export * from "./support.repo";
export * from "./webhooks.repo";
export * from "./reviews.repo";
export * from "./favorites-cart.repo";
export * from "./promos.repo";
export * from "./referrals.repo";
export * from "./growth-nudges.repo";
export * from "./ops-alerts.repo";
export * from "./wallet.repo";
