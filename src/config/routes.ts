// src/config/routes.ts
// Single source of truth for all application routes and typed URL builders.
// Never hardcode route strings outside this module.

function safeSegment(value: string): string {
  return encodeURIComponent(value.trim());
}

/**
 * Canonical application routes grouped by access boundary.
 */
export const routes = {
  public: {
    home: "/",
    kitchens: "/kitchens",
    kitchen: (slug: string): string => `/kitchens/${safeSegment(slug)}`,
    partner: "/partner",
    partnerApply: "/partner/apply",
    menu: "/menu",
    about: "/about",
    privacyPolicy: "/privacy-policy",
    terms: "/terms",
    refundPolicy: "/refund-policy",
    foodSafety: "/food-safety",
    support: "/support",
    offline: "/offline",
  },
  auth: {
    login: "/auth/login",
    signup: "/auth/signup",
    callback: "/auth/callback",
    mfaChallenge: "/auth/mfa",
    signOut: "/auth/signout",
  },
  customer: {
    account: "/account",
    addresses: "/addresses",
    checkout: "/checkout",
    notifications: "/notifications",
    orders: "/orders",
    settings: "/settings",
    orderDetail: (orderId: string): string => `/orders/${safeSegment(orderId)}`,
    orderPayment: (orderId: string): string => `/orders/${safeSegment(orderId)}/payment`,
    orderInvoice: (orderId: string): string => `/orders/${safeSegment(orderId)}/invoice`,
    subscriptions: "/subscriptions",
    subscriptionDetail: (subscriptionId: string): string =>
      `/subscriptions/${safeSegment(subscriptionId)}`,
  },
  chef: {
    dashboard: "/chef",
    profile: "/chef/profile",
    prep: "/chef/prep",
    onboarding: "/chef/onboarding",
    dishes: "/chef/menu",
    menu: "/chef/menu",
    schedule: "/chef/schedules",
    schedules: "/chef/schedules",
    orders: "/chef/orders",
    orderDetail: (orderId: string): string => `/chef/orders/${safeSegment(orderId)}`,
    payouts: "/chef/payouts",
  },
  admin: {
    dashboard: "/admin",
    payments: "/admin/payments",
    paymentDetail: (paymentId: string): string => `/admin/payments/${safeSegment(paymentId)}`,
    refunds: "/admin/refunds",
    partners: "/admin/partners",
    demand: "/admin/demand",
    kitchens: "/admin/kitchens",
    localities: "/admin/localities",
    broadcasts: "/admin/broadcasts",
    configs: "/admin/config",
    config: "/admin/config",
    auditLogs: "/admin/audit-logs",
    payouts: "/admin/payouts",
    support: "/admin/support",
  },
  api: {
    health: "/api/health",
    cronExpiry: "/api/cron/expire-orders",
    cronEnforceSlas: "/api/cron/enforce-slas",
    cronReconcilePayments: "/api/cron/reconcile-payments",
    notificationsUnread: "/api/notifications/unread",
    pushSubscription: "/api/notifications/push-subscription",
    accountExport: "/api/account/export",
    chefCoverUpload: "/api/chef/cover-upload",
    chefDishPhotoUpload: "/api/chef/dish-photo-upload",
    partnerKycUpload: "/api/partner/kyc-upload",
    locationReverse: "/api/location/reverse",
    locationSearch: "/api/location/search",
    razorpayVerify: "/api/payments/razorpay/verify",
    razorpayWebhook: "/api/webhooks/razorpay",
    paymentWebhook: (provider: string): string => `/api/webhooks/payments/${safeSegment(provider)}`,
  },
} as const;

export type AppRoutes = typeof routes;
