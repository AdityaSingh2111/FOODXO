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
    about: "/about",
    contact: "/contact",
    kitchens: "/kitchens",
    localities: "/localities",
    tiffins: "/tiffins",
    kitchen: (slug: string): string => `/kitchens/${safeSegment(slug)}`,
    localityCity: (citySlug: string): string => `/localities/${safeSegment(citySlug)}`,
    locality: (citySlug: string, localitySlug: string): string =>
      `/localities/${safeSegment(citySlug)}/${safeSegment(localitySlug)}`,
    tiffinCity: (citySlug: string): string => `/tiffins/${safeSegment(citySlug)}`,
    tiffinLocality: (citySlug: string, localitySlug: string): string =>
      `/tiffins/${safeSegment(citySlug)}/${safeSegment(localitySlug)}`,
    partner: "/partner",
    partnerApply: "/partner/apply",
    privacyPolicy: "/privacy-policy",
    terms: "/terms",
    refundPolicy: "/refund-policy",
    shippingPolicy: "/shipping-policy",
    foodSafety: "/food-safety",
    support: "/support",
    sitemap: "/sitemap.xml",
    offline: "/offline",
  },
  auth: {
    login: "/auth/login",
    signup: "/auth/signup",
    forgotPassword: "/auth/forgot-password",
    resetPassword: "/auth/reset-password",
    callback: "/auth/callback",
    mfaChallenge: "/auth/mfa",
    signOut: "/auth/signout",
  },
  customer: {
    addresses: "/addresses",
    checkout: "/checkout",
    notifications: "/notifications",
    orders: "/orders",
    settings: "/settings",
    wallet: "/wallet",
    orderDetail: (orderId: string): string => `/orders/${safeSegment(orderId)}`,
    orderInvoice: (orderId: string): string => `/orders/${safeSegment(orderId)}/invoice`,
    subscriptions: "/subscriptions",
    subscriptionDetail: (subscriptionId: string): string =>
      `/subscriptions/${safeSegment(subscriptionId)}`,
  },
  chef: {
    dashboard: "/chef",
    profile: "/chef/profile",
    prep: "/chef/prep",
    menu: "/chef/menu",
    schedules: "/chef/schedules",
    orders: "/chef/orders",
    payouts: "/chef/payouts",
  },
  admin: {
    dashboard: "/admin",
    payments: "/admin/payments",
    promos: "/admin/promos",
    refunds: "/admin/refunds",
    partners: "/admin/partners",
    demand: "/admin/demand",
    localities: "/admin/localities",
    broadcasts: "/admin/broadcasts",
    config: "/admin/config",
    payouts: "/admin/payouts",
    support: "/admin/support",
  },
  api: {
    health: "/api/health",
    cronExpiry: "/api/cron/expire-orders",
    cronEnforceSlas: "/api/cron/enforce-slas",
    cronGrowthNudges: "/api/cron/growth-nudges",
    cronReconcilePayments: "/api/cron/reconcile-payments",
    cronDispatchNotifications: "/api/cron/dispatch-notifications",
    cartDraft: "/api/cart/draft",
    favoritesToggle: "/api/favorites/toggle",
    promosPreview: "/api/promos/preview",
    orderReorder: (orderId: string): string => `/api/orders/${safeSegment(orderId)}/reorder`,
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
  },
} as const;

export type AppRoutes = typeof routes;
