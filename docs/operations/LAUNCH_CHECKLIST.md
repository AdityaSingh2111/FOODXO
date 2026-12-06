# Pre-Launch Operations & Security Readiness Checklist

> Complete and sign off every item below before flipping production traffic live.
> Pilot locality, brand identity, tax rates, and merchant UPI credentials remain database-driven via `localities` and `runtime_configs`—never hardcoded.

---

## 1. Environment Variables & Secrets Hygiene

- [ ] **Public (`NEXT_PUBLIC_*` only)**:
  - `NEXT_PUBLIC_APP_URL` set to the canonical HTTPS production origin.
  - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` verified against the production Supabase project.
  - `NEXT_PUBLIC_R2_PUBLIC_URL` (if distinct CDN host used for public dish photographs).
  - `NEXT_PUBLIC_SENTRY_DSN` configured cleanly (optional telemetry).
- [ ] **Server-Only Secrets (NEVER prefixed with `NEXT_PUBLIC_`)**:
  - `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_JWT_SECRET` stored exclusively in deployment encrypted environment secrets.
  - `CRON_SECRET` generated with at least 32 random bytes (`openssl rand -hex 32`) and configured in both Vercel Environment Variables and Scheduler headers.
  - Cloudflare R2 credentials (`CLOUDFLARE_R2_ACCOUNT_ID` / `R2_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID` / `R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY` / `R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET_NAME` / `R2_BUCKET_NAME`) scoped to object `PUT`/`GET` on the target bucket only.
  - Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL` verified SPF/DKIM domain) and Telegram (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID`, `TELEGRAM_CHEF_GROUP_CHAT_ID`) configured and smoke-tested.
- [ ] **Supabase Auth Production Security & Email (Dashboard)**:
  - **Authentication → Emails (Custom SMTP)** enabled with verified Resend (`smtp.resend.com`) or Brevo SMTP credentials and matching `no-reply@` sender on verified SPF/DKIM/DMARC domain; confirm **Rate Limits → Emails sent** is raised above default built-in limits.
  - **Authentication → URL Configuration**: **Site URL** set to canonical production origin and **Redirect URLs** include `/auth/callback` for production (`https://foodxo.in/auth/callback`, `www` if used) and preview origins.
  - **Authentication → Email Templates**: Confirm Signup & Reset Password templates use `/auth/callback?token_hash={{ .TokenHash }}&type=signup` / `type=recovery&next=/auth/reset-password` (avoids cross-device/in-app browser PKCE failures).
  - **Authentication → Bot Protection & Password Security**: Enable Cloudflare Turnstile CAPTCHA and Leaked Password Protection (HaveIBeenPwned) in Supabase Auth settings, and set `SUPABASE_AUTH_CAPTCHA_ENABLED=true` in production environment variables so `auth.actions.ts` forwards single-use `captchaToken` values directly to Supabase Auth without double-consuming them.

---

## 2. Database Schema, RLS Parity & Admin `aal2` MFA

- [ ] Apply migrations `00001` through `00006` cleanly to production PostgreSQL and verify `supabase/seed.sql` has no fixture test users or unapproved locality defaults.
- [ ] Confirm **Row Level Security (RLS)** is enabled on all 27 core tables and that `rpc_expire_unpaid_orders` + `rpc_claim_outbox_notifications` are executable **exclusively** by `service_role` (revoked from `PUBLIC`, `anon`, and `authenticated`).
- [ ] Confirm initial Admin operator profile has active `user_roles` (`role = 'admin'`, `revoked_at IS NULL`) and has enrolled & verified TOTP **MFA (`aal2`)** before signing into `/admin`.
- [ ] Confirm `user_metadata` is NOT used anywhere for authorization checks.

---

## 3. Pilot Business & `runtime_configs` Sign-Off

- [ ] Insert approved pilot locality record(s) in `public.localities` (`is_active = true`, verified delivery PIN codes).
- [ ] Configure non-hardcoded `runtime_configs` values via `/admin/config` (`aal2` MFA + written change reason):
  - Platform brand display settings & support contact details
  - Merchant UPI VPA / QR instructions (`is_public = false` or scoped securely for checkout)
  - Commission basis points (`commissionBps`) and minimum order / delivery fee thresholds
  - `paymentUpiExpiryMinutes`, `customerCancelBeforeAccept`, `customerCancelCutoffMinutes`
  - `foodTaxBps` / `deliveryTaxBps` after Chartered Accountant sign-off (remain `0` until approved).

---

## 4. Cloudflare R2 Storage Isolation & CORS Policy

- [ ] Enforce strict separation between public dish media (`kitchens/<kitchenId>/dishes/*`) and private chef KYC documents (`kyc/<kitchenId>/<documentType>/*`)—ensure public CDN bindings / custom domains **deny** `/kyc/*` paths (via bucket policy or Cloudflare WAF Rule / separate private bucket).
- [ ] Configure bucket CORS on Cloudflare R2 restricting direct browser `PUT` uploads strictly to `NEXT_PUBLIC_APP_URL`:

```json
[
  {
    "AllowedOrigins": ["https://your-production-domain.example"],
    "AllowedMethods": ["PUT", "HEAD"],
    "AllowedHeaders": ["content-type", "content-length"],
    "MaxAgeSeconds": 300
  }
]
```

- [ ] Verify EXIF/metadata stripping pipeline is active for user-uploaded assets and verify `403`/rejection for disallowed MIME types (`image/svg+xml`, `text/html`).

---

## 5. Automated Cron Jobs & Notifications Verification

- [ ] Confirm `vercel.json` cron schedules are registered in deployment dashboard:
  - `/api/cron/expire-orders` (`*/5 * * * *`)
  - `/api/cron/dispatch-notifications` (`*/2 * * * *`)
- [ ] Verify unauthenticated `GET /api/cron/expire-orders` and `GET /api/cron/dispatch-notifications` return HTTP `401`.
- [ ] Verify authorized `GET` with `Authorization: Bearer <CRON_SECRET>` returns `200 OK` without exposing secrets or database details.
- [ ] Confirm `GET /api/health` returns `200 OK` `{ "status": "ok", "timestamp": "..." }` with `Cache-Control: no-store`.

---

## 6. Manual UPI Verification & Four-State Refund SOP

- [ ] Confirm operations team is trained on Stage-1 manual UPI verification:
  1. Never confirm payment from UTR submission alone (`submitted` != `verified`).
  2. Independently verify the 12-digit UTR in the merchant bank / PSP settlement statement.
  3. Record confirmation or rejection atomically inside `/admin/payments` (`aal2` required), verifying balanced `PLATFORM_BANK` ledger journal entry.
- [ ] Confirm refund operators follow strict manual 4-state transitions (`requested -> approved -> processed` or `requested -> rejected`) with external payout reference numbers logged cleanly—no automated refund jobs enabled.

---

## 7. Security Headers, Backups & Disaster Recovery Drill

- [ ] Verify production HTTP response headers on `/`:
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `Content-Security-Policy` permits only self, Supabase project origin, and configured R2 origins.
- [ ] Verify automated nightly PostgreSQL PITR / encrypted off-site backups are active and perform a staging restore drill confirming `audit_logs`, `ledger_journals`, `ledger_entries`, and `invoice_counters` integrity before launch.
