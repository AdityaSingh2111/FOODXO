---
trigger: glob
globs: "{supabase/**,src/server/**}"
---

# Database and Security Rules

These rules apply to all Supabase migrations (`supabase/**`) and server-side code (`src/server/**`). All AI agents working on these files must comply fully.

## Authorisation — Live Database Checks

**Never use `user_metadata` or JWT claims as the authorisation source for roles or permissions.**

All authorisation decisions must use live database checks:

- `profiles.is_active` — checked on every sensitive operation
- `user_roles` table — roles fetched from the database, not from JWT claims
- Central `authorize()` function in `src/server/auth/authorize.ts` — the single authorisation gateway

No shortcut routes, no "trust the client on this one", no session-scoped permission caching for sensitive operations.

## Row Level Security (RLS)

- Every table in `supabase/migrations/` MUST have RLS enabled.
- RLS policies must match the server-side authorisation logic in `src/server/auth/authorize.ts`.
- RLS is a **second security boundary**, not the primary one — server-side checks must pass first.
- Never disable RLS for convenience. Never create `USING (true)` policies on sensitive tables.

## Admin Authentication — Dual-Layer MFA

Admin operations require `aal2` (MFA-verified) sessions:

- Check `auth.jwt() ->> 'aal' = 'aal2'` in RLS policies for admin tables.
- Verify `aal2` in `authorize()` before any admin server action.
- Never allow admin operations on `aal1`-only sessions.

## Session Management

- **15-minute JWT expiry** — enforced via Supabase Auth configuration.
- **Global sign-out** invalidates the refresh token; existing short-lived JWTs remain valid until expiry. Document this limitation honestly — do not claim instantaneous session revocation.
- **Supabase Realtime revocation limitation:** Existing Realtime WebSocket connections are NOT immediately terminated when a session is revoked. New connection attempts will be rejected, but existing connections continue until they reconnect. Never claim Realtime sessions are instantaneously revocable.

## Currency — Integer Paise

**All monetary amounts in the database and application logic MUST be stored and computed as integer paise (1 INR = 100 paise).**

- Never store amounts as floats or decimals with currency semantics.
- Display formatting (e.g., `₹99.00`) is a presentation concern handled in `src/lib/utils/`.
- Server computes all amounts — never trust client-supplied prices.

## Timezone — IST

- Meal dates and cutoff times are in `Asia/Kolkata` (IST, UTC+5:30).
- Store timestamps as `TIMESTAMPTZ` in UTC in the database.
- Apply IST business rules (cutoff times, meal dates) in server-side logic, not in the database.
- Use `DateTimePicker` component with IST lock for all date/time inputs.

## Inventory — Deterministic Row Locking

- Stock reservation MUST use `SELECT ... FOR UPDATE` with a deterministic ordering to prevent deadlocks.
- Inventory movements follow conservation: every reservation must have a corresponding release or fulfillment.
- Unique movement references enforce idempotency — no double reservations.
- Release is restricted to the appropriate state transitions (see order state machine in `docs/architecture/SYSTEM_SPEC.md`).

## Order State Transitions

Order state transitions are enforced at the database level via check constraints or triggers. No application-level state machine replacement is acceptable. See `docs/architecture/SYSTEM_SPEC.md` Section D for the approved state machine.

## Payment Rules — Manual UPI (Stage 1)

- UTR submission is NOT payment confirmation. Never set order/payment status to paid/verified based on form submission alone.
- Only authorised admin verification (with `aal2` session) can transition payment to `verified` and order to paid.
- Atomic payment verification: use `SELECT ... FOR UPDATE` or equivalent to prevent concurrent duplicate confirmations.
- Duplicate UTR submissions: prevent via database unique constraint on `payments.utr_submitted`.
- Merchant UPI configuration (QR, UPI ID, instructions) stored in `runtime_configs`, access-controlled, never hardcoded.

## Refunds — Manual Only

Four-state FSM: `requested → approved → processed` or `requested → rejected`.

- No automated refund workers.
- No external refund API automation.
- Cumulative refund amount must never exceed verified payment amount (database constraint + server check).
- Full audit trail required.

## Financial Ledger

- Two-table append-only double-entry ledger: `ledger_journals` + `ledger_entries`.
- 9 accounts (see `docs/architecture/SYSTEM_SPEC.md` Section F).
- Stage-1 manual UPI receipts post to `PLATFORM_BANK` (not `PG_CLEARING`).
- `PG_CLEARING` and gateway settlement flows remain dormant until Stage-2 automated gateways.
- Ledger entries are immutable — no updates or deletes to ledger rows.
- Do not post ledger entries based on unverified/uncaptured payment events.

## Invoice Counters

- Financial-year invoice counters (`invoice_counters`) must be gap-free.
- Use `SELECT ... FOR UPDATE` to claim the next counter value — never rely on application-layer sequencing.

## Notification Outbox

- At-least-once delivery semantics via `notification_outbox` table.
- Outbox records are created in the same transaction as the triggering event.
- Delivery workers are idempotent — duplicate delivery is safe.
- Failed deliveries are retried with exponential backoff; never silently dropped.

## Supabase Realtime — Minimal Payloads

- Realtime subscriptions receive **minimal ID-only payloads** only (e.g., `order_id`, `payment_id`).
- Clients must fetch full data server-side after receiving a Realtime event.
- Never broadcast sensitive business data (amounts, personal information, UTRs) over Realtime payloads.

## Image Upload Security — Mandatory Server-Side Controls

**Client-side compression and client-side EXIF stripping are UX/bandwidth optimisations only. They are NOT security controls.**

All image uploads (food photographs and KYC documents) MUST enforce:

1. **Server-side MIME type verification** — read and validate magic bytes, not just the `Content-Type` header.
2. **Server-side file size limits** — reject oversized files at the server boundary.
3. **Server-side dimension checks** — verify image dimensions are within acceptable bounds.
4. **Server-side EXIF/metadata stripping** — mandatory before storage. Must include GPS coordinate removal.

Failure to enforce these server-side controls is a security vulnerability, not a deferred task.

## Service-Role Credentials

- `SUPABASE_SERVICE_ROLE_KEY` MUST only be used in:
  - `src/server/data/system/` (admin DB client)
  - CI/CD scripts and ops tooling
- Never import service-role credentials in `src/lib/`, `src/features/`, `src/app/`, or `src/components/`.
- Apply `import "server-only"` to all modules that use the service-role key.

## Audit Logs

All sensitive operations (payment state changes, refund actions, admin operations, role changes) must write to `audit_logs` with:

- Actor (user ID + role)
- Action
- Target entity (table + ID)
- Before/after state
- Timestamp (UTC)
- IP address (where available)

Audit log entries are immutable — no updates or deletes.
