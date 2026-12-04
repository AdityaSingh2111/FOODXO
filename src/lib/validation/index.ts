// src/lib/validation/index.ts
// Authoritative barrel export for all shared Zod validation schemas and inferred types.
export {
  idempotencyKeySchema,
  indianPhoneSchema,
  indianPincodeSchema,
  istDateSchema,
  istTimeSchema,
  normalizeIndianPhone,
  paginationSchema,
  paiseSchema,
  positivePaiseSchema,
  slugSchema,
  uuidSchema,
} from "./common.schema";
export type { PaginationInput } from "./common.schema";

export {
  accountDeletionRequestSchema,
  addressInputSchema,
  updateProfileSchema,
} from "./identity.schema";
export type {
  AccountDeletionRequestInput,
  AddressInput,
  UpdateProfileInput,
} from "./identity.schema";

export {
  DIETARY_TYPES,
  MEAL_CATEGORIES,
  dishPhotoUrlSchema,
  menuItemInputSchema,
  publishScheduleSchema,
  scheduleItemInputSchema,
} from "./catalog.schema";
export type {
  DietaryType,
  MenuItemInput,
  PublishScheduleInput,
  ScheduleItemInput,
} from "./catalog.schema";

export { adminVerifyManualUpiSchema, submitManualUpiUtrSchema } from "./payment.schema";
export type { AdminVerifyManualUpiInput, SubmitManualUpiUtrInput } from "./payment.schema";

export {
  MANUAL_REFUND_REASON_CODES,
  SUBSCRIPTION_CANCEL_MODES,
  adminExecuteRefundSchema,
  adminProcessManualRefundSchema,
  adminRejectManualRefundSchema,
  cancelSubscriptionAdminSchema,
  createKitchenPayoutBatchSchema,
  createManualRefundRequestSchema,
  markKitchenPayoutPaidSchema,
} from "./refund.schema";
export type {
  AdminExecuteRefundInput,
  AdminProcessManualRefundInput,
  AdminRejectManualRefundInput,
  CancelSubscriptionAdminInput,
  CreateKitchenPayoutBatchInput,
  CreateManualRefundRequestInput,
  ManualRefundReasonCode,
  MarkKitchenPayoutPaidInput,
} from "./refund.schema";

export {
  RUNTIME_CONFIG_KEYS,
  runtimeConfigValueSchemas,
  updateRuntimeConfigSchema,
} from "./config.schema";
export type { RuntimeConfigKey, UpdateRuntimeConfigInput } from "./config.schema";

export {
  DEVICE_LOCATION_SOURCES,
  coordinatesSchema,
  deviceLocationSchema,
  deviceLocationSourceSchema,
  latitudeSchema,
  locationSearchQuerySchema,
  longitudeSchema,
  reverseGeocodeQuerySchema,
  submitLocationWaitlistSchema,
} from "./location.schema";
export type {
  CoordinatesInput,
  DeviceLocationPayload,
  SubmitLocationWaitlistInput,
} from "./location.schema";

export {
  SUBSCRIPTION_MEAL_DAY_STATUSES,
  TIFFIN_DIETARY_TYPES,
  TIFFIN_MEAL_SLOTS,
  TIFFIN_PLAN_TYPES,
  TIFFIN_SERVICE_DAYS,
  TIFFIN_SUBSCRIPTION_STATUSES,
  WEEKDAY_MENU_KEYS,
  createSubscriptionSchema,
  submitSubscriptionUtrSchema,
  toggleMealSkipSchema,
  verifySubscriptionPaymentSchema,
  weeklyMenuSchema,
} from "./subscription.schema";
export type {
  CreateSubscriptionInput,
  SubmitSubscriptionUtrInput,
  SubscriptionMealDayStatus,
  TiffinDietaryType,
  TiffinMealSlot,
  TiffinPlanType,
  TiffinServiceDays,
  TiffinSubscriptionStatus,
  ToggleMealSkipInput,
  VerifySubscriptionPaymentInput,
  WeeklyMenu,
  WeekdayMenuKey,
} from "./subscription.schema";

export {
  CHEF_APPLICATION_STATUSES,
  GUIDELINES_KEYS,
  KYC_UPLOAD_MIME_TYPES,
  PARTNER_KYC_SLOTS,
  chefApplicationSchema,
  guidelinesChecklistSchema,
  kitchenCoverUrlSchema,
  kycDocKeysSchema,
  markMealDeliveredSchema,
  normalizeKycContentType,
  partnerKycUploadRequestSchema,
  reviewChefApplicationSchema,
} from "./partner.schema";

export {
  createLocalitySchema,
  parseLocalityPincodesText,
  slugifyLocalityName,
  toggleLocalityActiveSchema,
  updateLocalitySchema,
} from "./locality.schema";
export type {
  AdminLocalityView,
  CreateLocalityInput,
  ToggleLocalityActiveInput,
  UpdateLocalityInput,
} from "./locality.schema";
export type {
  ChefApplicationInput,
  ChefApplicationStatus,
  GuidelinesChecklist,
  GuidelinesChecklistKey,
  KycDocKeys,
  KycUploadMimeType,
  MarkMealDeliveredInput,
  PartnerKycSlot,
  PartnerKycUploadRequestInput,
  ReviewChefApplicationInput,
} from "./partner.schema";

export {
  CHEF_GENDERS,
  CHEF_GENDER_LABELS,
  CHEF_VERIFICATION_STATUSES,
  adminVerificationDecisionSchema,
  chefDobSchema,
  chefGenderSchema,
  chefLegalNameSchema,
  chefPrivatePhoneSchema,
  chefVerificationRequestInputSchema,
  getChefDobBounds,
  kycObjectKeySchema,
} from "./chef-profile.schema";
export type {
  AdminVerificationDecisionInput,
  ChefGender,
  ChefVerificationRequestInput,
  ChefVerificationStatus,
} from "./chef-profile.schema";

export { cancelChefVacationSchema, scheduleChefVacationSchema } from "./vacations.schema";
export type { CancelChefVacationInput, ScheduleChefVacationInput } from "./vacations.schema";

export {
  createSupportTicketSchema,
  replySupportTicketSchema,
  updateSupportTicketStatusSchema,
} from "./support.schema";
export type {
  CreateSupportTicketInput,
  ReplySupportTicketInput,
  UpdateSupportTicketStatusInput,
} from "./support.schema";

export {
  KITCHEN_REVIEW_TAGS,
  cartDraftItemSchema,
  claimReferralCodeSchema,
  createAdminPromoSchema,
  moderateKitchenReviewSchema,
  previewPromoSchema,
  promoCodeStringSchema,
  promoDiscountTypes,
  replyKitchenReviewSchema,
  saveCartDraftSchema,
  submitKitchenReviewSchema,
  toggleAdminPromoSchema,
  toggleFavoriteKitchenSchema,
} from "./growth.schema";
export type {
  CreateAdminPromoInput,
  SaveCartDraftInput,
  SubmitKitchenReviewInput,
} from "./growth.schema";

export {
  WALLET_FILTER_TABS,
  issueGoodwillCreditSchema,
  walletPassbookFilterSchema,
} from "./wallet.schema";
export type {
  IssueGoodwillCreditInput,
  WalletFilterTab,
  WalletPassbookFilterInput,
} from "./wallet.schema";
