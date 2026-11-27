# SYSTEM_SPEC.md — Homemade Food Marketplace Architecture Specification

> **Status:** Authoritative — Prompt 01 Foundation
> **Last updated:** 2026-11-27
> **Supabase capability verification date:** 2026-11-27
> **Architecture owner:** Engineering Lead
>
> This document is the authoritative technical specification. It is maintained alongside code.
> All AI coding agents must consult this document before implementing features.
> Items marked **`REQUIRES TECHNICAL VALIDATION`** must be validated against the V4 specification or vendor documentation prior to implementation.
> Items marked **`PENDING BUSINESS APPROVAL`** await a business or Chartered Accountant decision.

---

## A. Product Architecture

### Overview

The Homemade Food Marketplace is a **single Next.js modular monolith** built on the App Router. It serves four role areas within one cohesive codebase:

| Area               | Status                     | Responsibility                                                                                                                                                              |
| ------------------ | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Customer**       | Planned                    | Discover active localities/kitchens, browse scheduled daily menus, place orders, submit Stage-1 manual UPI UTRs, track orders, manage addresses and profile                 |
| **Chef / Kitchen** | Planned                    | Maintain dish library, publish date-scoped daily menus, manage stock/availability, accept and fulfil orders, view payout statements                                         |
| **Admin**          | Planned                    | Verify Stage-1 manual UPI UTR submissions (`aal2` MFA), process manual refunds, approve/suspend kitchens, activate localities, manage `runtime_configs`, inspect audit logs |
| **Delivery**       | Future (`Stage 2` trigger) | Accept and complete delivery assignments                                                                                                                                    |

### Framework & Toolchain Architecture (Pinned Versions)

| Package / Runtime                             | Exact Pinned Version | Role                                                                                      |
| --------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------- |
| `node` (`engines`)                            | `22.23.5`            | Server runtime                                                                            |
| `pnpm` (`packageManager`)                     | `12.23.0`            | Package manager                                                                           |
| `next`                                        | `16.4.6`             | App Router framework (`output: 'standalone'`)                                             |
| `react` / `react-dom`                         | `19.3.1`             | UI runtime (Server Components by default)                                                 |
| `typescript`                                  | `6.0.3`              | Strict type-checking (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) |
| `tailwindcss` / `@tailwindcss/postcss`        | `4.3.5`              | Utility CSS with centralised three-layer tokens (Prompt 02)                               |
| `eslint`                                      | `9.39.5`             | Flat config linting (`--max-warnings=0`)                                                  |
| `eslint-config-next`                          | `16.4.6`             | Next.js Core Web Vitals & TypeScript flat lint rules                                      |
| `@typescript-eslint/eslint-plugin` / `parser` | `8.74.0`             | Type-checked lint rules, banning `any` and `@ts-ignore`/`@ts-nocheck`                     |
| `eslint-plugin-boundaries`                    | `7.4.5`              | Modular monolith domain and layer boundary enforcement                                    |
| `eslint-plugin-import-x`                      | `4.18.1`             | Circular dependency prohibition (`import-x/no-cycle: error`)                              |
| `prettier` / `prettier-plugin-tailwindcss`    | `3.10.1` / `0.6.11`  | Code formatting                                                                           |
| `vitest` / `@vitejs/plugin-react`             | `5.1.2` / `6.3.0`    | Unit and component test runner                                                            |

- **Neutral internal branding:** No brand name (`HomePlate`, `NIVALA`, etc.) is hardcoded in UI, routes, components, metadata, or database defaults. Application identity and branding are database-driven via `runtime_configs`.
- **Pilot locality:** No pilot locality is approved yet (`PENDING BUSINESS APPROVAL`). Locality activation is database-driven via `localities` and `runtime_configs`.

### Module Structure & Single Source of Truth

```text
src/
├── app/                     ← Next.js route segments (Server Components by default)
├── config/routes.ts         ← Authoritative typed route constants
├── styles/                  ← Global CSS; tokens.css deferred to Prompt 02
├── components/
│   ├── ui/                  ← Authoritative shared UI primitives (Radix/shadcn foundation)
│   ├── patterns/            ← Composed cross-feature UI patterns
│   └── shells/              ← Role-aware navigation shells
├── lib/                     ← Client-safe shared utilities (zero server-only dependencies)
│   ├── domain/              ← Authoritative pure TypeScript business rules (no React/Next/Supabase)
│   ├── validation/          ← Authoritative Zod validation schemas
│   ├── errors/              ← Authoritative AppResult<T> error contract & typed codes
│   ├── seo/                 ← Authoritative metadata builders, canonical URLs, JSON-LD helpers
│   ├── supabase/            ← Browser Supabase client factory (anon/publishable key only)
│   └── utils/               ← Currency, IST date, and shared formatting helpers
├── server/                  ← Server-only codebase
│   ├── auth/authorize.ts    ← Authoritative live DB authorisation & MFA enforcement
│   ├── data/
│   │   ├── repositories/    ← Authoritative typed database access layer
│   │   └── system/          ← Service-role Supabase client (isolated to server ops/data)
│   ├── domains/             ← Central business domain services (downward dependency DAG)
│   ├── orchestrators/       ← Cross-domain workflow coordination
│   ├── integrations/        ← External adapters (payments, notifications, storage)
│   └── actions/             ← Narrowly scoped Next.js Server Actions callable from Client Components
└── features/                ← Feature-scoped UI and client state (catalog, checkout, orders, chef, admin)
```

### Responsibility-Based Server/Client Boundaries

- **Server Components, Route Handlers, and server-side orchestration** may import approved server modules (`src/server/auth/**`, `src/server/domains/**`, `src/server/orchestrators/**`, `src/server/integrations/**`, `src/server/actions/**`), except `src/app/**` and `src/features/**` may not bypass domain/action boundaries by importing `src/server/data/**` directly.
- **Client Components (`'use client'`)** may ONLY import:
  - `src/server/actions/**` (narrowly scoped Server Actions)
  - `src/lib/**` (client-safe utilities)
  - `src/config/**` (non-secret constants)
  - `src/components/ui/**`
- **Client Components MUST NEVER directly or transitively import:**
  - `src/server/data/**`, `src/server/domains/**`, `src/server/auth/**`, `src/server/integrations/**`, `src/server/orchestrators/**`
  - Service-role Supabase credentials (`SUPABASE_SERVICE_ROLE_KEY`)
  - Any module importing `"server-only"`
- **Shared client-safe utilities (`src/lib/**`)** must never depend on server-only modules or `"server-only"`.
- **`import "server-only"`** must be placed at the top of modules in `src/server/data/**`, `src/server/domains/**`, `src/server/auth/**`, `src/server/integrations/**`, and `src/server/orchestrators/**`. It must NOT be applied indiscriminately to `src/server/actions/**`, because Server Actions must remain callable from Client Components.
- **Every Server Action function MUST independently perform:**
  1. Authentication check (valid session)
  2. Authorisation check (`authorize()` live DB role/active check)
  3. Input validation (Zod schema)
  4. Resource ownership verification
- **Executable enforcement:** Enforced automatically by `eslint-plugin-boundaries` (`eslint.config.mjs`) and the TypeScript AST static-analysis script at `scripts/check-client-boundaries.mjs` (`pnpm check:boundaries` / `pnpm verify`), backed by passing and failing unit tests in `tests/unit/client-boundary.test.ts`.

### Domain Dependency Order (DAG)

Arrow semantics: **A → B** means **A may import from B** (higher-level depends on lower-level).

```text
settlements → payments → orders → catalog → kitchens → identity → localities → operations
engagement → operations
```

- Lower-level domains never import higher-level domains.
- Cross-domain workflows are coordinated exclusively inside `src/server/orchestrators/`.
- Zero circular imports are permitted (`import-x/no-cycle: error`).

### Payment Architecture Separation (Three Distinct Concepts)

1. **`ManualUpiPaymentMethod` (Stage 1):** Stage-1 manual workflow covering merchant UPI QR & instruction display, customer 12-digit UTR submission, and independent administrator verification against merchant bank/UPI records. It is NOT forced into an automated gateway-provider abstraction.
2. **`PaymentProvider` (Future — Stage 2):** Dormant automated payment-gateway adapter abstraction in `src/server/integrations/payments/` for providers such as Razorpay or Cashfree (gateway order creation, webhook signature verification, settlement reconciliation). Not implemented in Stage 1.
3. **Shared Payment Domain (`src/server/domains/payments/`):** Authoritative payment records, server-computed amounts (integer paise), state transitions, auditability, refund controls, and order associations shared across Stage-1 manual UPI and future automated gateway methods.

---

## B. Stage-1 Infrastructure

> **Implementation status:** Documented target architecture only. Staging and production infrastructure are NOT yet deployed.

### Environment & Service Topology

| Environment / Asset        | Infrastructure                                        | Notes                                                                                                 |
| -------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Local development          | Supabase Local CLI                                    | Docker-backed local PostgreSQL, Auth, Storage                                                         |
| Staging database & auth    | Supabase Free                                         | Non-commercial staging/testing only; subject to 7-day inactivity pause                                |
| Staging app hosting        | A commercially permitted hosting arrangement          | Must satisfy vendor commercial-use terms (`REQUIRES TECHNICAL VALIDATION`)                            |
| Production database & auth | Supabase Pro (**intended production plan**)           | Not an automatic guarantee of complete backup/recovery reliability; see limits and backup plan below  |
| Production app hosting     | Mumbai-region VPS (`ap-south` proximity) with Coolify | Runs Next.js `output: 'standalone'` container behind TLS                                              |
| Food photographs           | Cloudflare R2                                         | Public optimised WebP delivery after mandatory server-side validation & EXIF stripping                |
| KYC documents              | Supabase private storage                              | Private bucket; strictly access-controlled via server-generated short-lived signed URLs               |
| Stage-1 customer email     | Resend                                                | Behind provider-independent `NotificationChannel` abstraction                                         |
| Stage-1 chef/admin alerts  | Telegram Bot API                                      | Behind provider-independent `NotificationChannel` abstraction; WhatsApp Cloud API deferred to Stage 2 |

### Verified Supabase Plan Capabilities

> **Verification date:** `2026-11-27` (checked against official Supabase pricing, database backup, PITR, and Realtime documentation).
> Free-tier services are NOT suitable for commercial production. Supabase Pro is the **intended production plan**, not a complete backup/recovery solution on its own.

| Capability / Limit                    | Supabase Free (Staging)                                                           | Supabase Pro (Intended Production Plan)                                                                                                                                                                              |
| ------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Base price**                        | \$0/month                                                                         | Starts at \$25/month (includes \$10 compute credit covering a Micro instance)                                                                                                                                        |
| **Active projects**                   | Up to 2 active projects                                                           | 1 project included; additional projects from \$10/month                                                                                                                                                              |
| **Database storage**                  | 500 MB per project                                                                | 8 GB included (overage billed per GB; `REQUIRES TECHNICAL VALIDATION` at launch)                                                                                                                                     |
| **Monthly Active Users (MAU)**        | 50,000 included                                                                   | 100,000 included (overage billed per MAU)                                                                                                                                                                            |
| **File storage**                      | 1 GB                                                                              | 100 GB included (overage billed per GB)                                                                                                                                                                              |
| **Egress**                            | 5 GB standard + 5 GB cached egress/month                                          | 250 GB standard + 250 GB cached egress/month (overage billed per GB)                                                                                                                                                 |
| **Realtime concurrent connections**   | 200 peak concurrent connections; 100 msgs/sec (2M msgs/month)                     | 500 peak concurrent connections; 500 msgs/sec included (scalable when Spend Cap is disabled)                                                                                                                         |
| **Inactivity pausing**                | **Yes — pauses after 7 consecutive days of inactivity** (manual unpause required) | **No automatic inactivity pausing**                                                                                                                                                                                  |
| **Automated daily backups**           | **None included** (manual `supabase db dump` only)                                | **Included — daily backups with 7-day retention**                                                                                                                                                                    |
| **Point-in-Time Recovery (PITR)**     | **Not available**                                                                 | **Paid add-on only** (approx. \$100/mo 7-day, \$200/mo 14-day, \$400/mo 28-day retention; typically requires at least Small compute add-on; covers PostgreSQL DB layer only, NOT Supabase Storage or secrets/config) |
| **Commercial production suitability** | Unsuitable (no backups, 7-day inactivity pause, strict limits)                    | Intended production plan; still requires off-site encrypted backups and restore drills                                                                                                                               |

- **Unverified / plan-dependent items (`REQUIRES TECHNICAL VALIDATION`):** Exact Supabase Pro Mumbai (`ap-south-1`) compute sizing latency/cost, exact uptime SLA terms, PITR activation decision/budget, and exact staging host selection under commercial-use rules.
- **Upgrade trigger:** Any commercial pre-launch / public beta or staging load requiring continuous uptime, backups, or >500 MB DB / >5 GB egress triggers immediate move to Pro (or dedicated non-pausing project).
- **Recovery responsibilities:** Supabase manages underlying disk/snapshot infrastructure on Pro, while the engineering team owns backup verification, PITR vs. daily RPO alignment, off-site encrypted backup execution, storage/configuration backups (excluded from Postgres PITR), and quarterly restore testing.

### Nightly Encrypted Database Backup Specification

Because neither Supabase Free backups nor Pro Postgres-only snapshots replace independent off-site disaster recovery, nightly backups require all seven controls:

| Control                       | Requirement                                                                                                                                                    |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Backup execution**          | Automated nightly logical/physical export (`pg_dump` / verified export job) run from `ops/` scheduler with exit-code alerting                                  |
| **Encryption**                | Client-side archive encryption (e.g., AES-256-GCM / GPG asymmetric key) prior to network transfer                                                              |
| **Key management**            | Decryption keys stored in an isolated secret manager separate from the backup storage bucket; documented key-rotation policy (`REQUIRES TECHNICAL VALIDATION`) |
| **Retention**                 | Defined daily/weekly retention window (e.g., minimum 30 days off-site) with automated expiry lifecycle rules                                                   |
| **Off-site storage**          | Stored in a separate provider/account/region isolated from the primary Supabase project and Coolify VPS                                                        |
| **Restore testing**           | Scheduled restore drills into an isolated verification database (`supabase db` local or temporary instance) with schema/row-count verification logged          |
| **Recovery responsibilities** | Explicit engineering runbook defining RPO/RTO targets, operator access (`aal2`), and step-by-step restore order (`REQUIRES TECHNICAL VALIDATION`)              |

---

## C. Database Schema Overview — 27-Table V4 Baseline

The V4 architecture baseline contains exactly **27 tables**. Exact column definitions, constraints, indexes, and triggers belong in `supabase/migrations/` and are NOT invented here.

| #   | Table                        | High-Level Responsibility & Primary Relationships                                                                                                                                                      |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `profiles`                   | User profile linked to `auth.users`; stores active status (`is_active`) and captured `+91` phone number (capture only — NOT phone verification). `REQUIRES TECHNICAL VALIDATION` for full column list. |
| 2   | `user_roles`                 | Server-controlled role assignments (`customer`, `chef`, `admin`, future `delivery`) referencing `profiles`. Authoritative source for RBAC (never `user_metadata`).                                     |
| 3   | `localities`                 | Service zones and activation state (`PENDING BUSINESS APPROVAL` for pilot locality). Referenced by `addresses`, `kitchens`, `orders`.                                                                  |
| 4   | `addresses`                  | Customer delivery addresses referencing `profiles` and `localities`.                                                                                                                                   |
| 5   | `kitchens`                   | Home kitchen entities referencing chef `profiles` and `localities`, with operational status flags. `REQUIRES TECHNICAL VALIDATION` for approval/suspension fields.                                     |
| 6   | `chef_documents`             | KYC and compliance document metadata referencing `kitchens`; files stored in Supabase private storage only. `REQUIRES TECHNICAL VALIDATION` for document types and review states.                      |
| 7   | `menu_items`                 | Dish catalog definitions belonging to `kitchens` (integer paise pricing, dietary metadata, R2 photo references).                                                                                       |
| 8   | `menu_schedules`             | Date-scoped (`Asia/Kolkata` IST) menu schedule headers belonging to `kitchens`. `REQUIRES TECHNICAL VALIDATION` for cutoff rules.                                                                      |
| 9   | `menu_schedule_items`        | Scheduled dish availability and stock limits joining `menu_schedules` and `menu_items`.                                                                                                                |
| 10  | `order_state_transitions`    | Database-enforced allowable order status transitions table. `REQUIRES TECHNICAL VALIDATION` for exact transition pairs from V4.                                                                        |
| 11  | `orders`                     | Order headers referencing customer `profiles`, `kitchens`, and `localities`, with server-computed integer paise totals.                                                                                |
| 12  | `order_items`                | Order line items referencing `orders` and `menu_schedule_items` / `menu_items` with server-computed unit prices.                                                                                       |
| 13  | `order_status_history`       | Append-only audit trail of order status changes referencing `orders`.                                                                                                                                  |
| 14  | `inventory_movements`        | Atomic stock reservation, fulfillment, and release records referencing `menu_schedule_items` and `orders` with unique idempotency keys. `REQUIRES TECHNICAL VALIDATION` for exact movement enum.       |
| 15  | `payments`                   | Authoritative payment records referencing `orders` with server-computed integer paise amounts, method type, status, Stage-1 UTR/verification metadata.                                                 |
| 16  | `refunds`                    | Manual refund records referencing `orders` and `payments`, governed by the 4-state FSM (`requested`, `approved`, `processed`, `rejected`).                                                             |
| 17  | `webhook_events`             | Idempotent inbound gateway webhook log for Stage-2 automated `PaymentProvider` adapters. **Dormant in Stage 1.**                                                                                       |
| 18  | `kitchen_payouts`            | Kitchen settlement batch headers referencing `kitchens`. `REQUIRES TECHNICAL VALIDATION` for settlement formula/schedule.                                                                              |
| 19  | `kitchen_payout_orders`      | Join table linking `kitchen_payouts` to settled `orders`.                                                                                                                                              |
| 20  | `kitchen_payout_adjustments` | Manual adjustment items referencing `kitchen_payouts`. `REQUIRES TECHNICAL VALIDATION` for adjustment types and approvals.                                                                             |
| 21  | `notification_outbox`        | Transactional outbox supporting at-least-once delivery semantics across notification channels.                                                                                                         |
| 22  | `runtime_configs`            | Central runtime configuration key-value store managed by `config.service.ts` (branding, localities, UPI instructions, cutoffs, flags).                                                                 |
| 23  | `runtime_config_versions`    | Immutable version history of configuration changes referencing `runtime_configs`.                                                                                                                      |
| 24  | `audit_logs`                 | Immutable security and operational audit trail recording actor, action, target, before/after context, and timestamps.                                                                                  |
| 25  | `invoice_counters`           | Financial-year gap-free invoice sequence counters locked with `SELECT ... FOR UPDATE`. `REQUIRES TECHNICAL VALIDATION` for invoice issuance trigger timing.                                            |
| 26  | `ledger_journals`            | Append-only double-entry accounting journal headers referencing triggering domain events.                                                                                                              |
| 27  | `ledger_entries`             | Append-only double-entry debit/credit lines referencing `ledger_journals` across the 9 established accounts.                                                                                           |

### Manual UPI Auditability Mapping onto the 27-Table Baseline

- **`payments`:** Records payment lifecycle status (`initiated` → `submitted` → `under_review` → `verified` / `rejected` / `expired`), submitted 12-digit UTR (protected against duplicate processing via unique database constraint), submission timestamp, admin verifier reference, verification timestamp, and verification/rejection notes.
- **`order_status_history`:** Records the atomic transition of the linked order to paid/placed when admin verification succeeds.
- **`audit_logs`:** Records every UTR submission, verification start, confirmation, rejection, and resubmission event with actor identity, timestamps, and state snapshot.
- **`ledger_journals` & `ledger_entries`:** Records verified receipt postings only after authorised admin verification succeeds (never on UTR submission).

> **PROPOSED SCHEMA REFINEMENTS (PENDING ARCHITECTURE APPROVAL)**
>
> To provide first-class relational history for multi-attempt UTR submissions and granular verification attempts without altering the 27-table baseline silently, the following additions are proposed for architecture approval prior to migration authoring:
>
> 1. **Proposed table `payment_verification_history`:** Append-only child table of `payments` recording each UTR submission, `under_review` claim, `verified`/`rejected`/`expired` outcome, submitted UTR snapshot, actor ID, timestamp, and notes. (Alternative: store multi-attempt history exclusively in `audit_logs`.)
> 2. **Proposed `payments` columns & constraints:**
>    - Unique partial/conditional index on normalised 12-digit UTR across non-rejected/active payment records (or globally unique UTR rule — `PENDING BUSINESS APPROVAL` on whether a mistyped/rejected UTR may be corrected or reused by the same order).
>    - `verification_claimed_by` / `verification_claimed_at` (or optimistic version/lock column) to prevent concurrent admin verification races alongside `SELECT ... FOR UPDATE`.
>    - `resubmission_count` and `expires_at` columns (`PENDING BUSINESS APPROVAL` on resubmission and expiry limits).

---

## D. State Machines

### D.1 Order State Machine

- **Confirmed lifecycle anchors:**
  1. Order created at checkout in an awaiting-payment state, linked to an `initiated` payment record and atomic inventory reservation.
  2. **Stage-1 critical invariant:** Only successful authorised admin verification of the manual UPI payment may atomically transition the order to **paid / placed**. Customer UTR submission NEVER transitions an order to paid/placed.
  3. Subsequent kitchen fulfilment, completion/delivery, cancellation, and refund transitions are enforced at the database level via `order_state_transitions` and logged in `order_status_history`.
- **Unspecified V4 details (`REQUIRES TECHNICAL VALIDATION`):** Exact enum names for all intermediate order states, complete permitted transition matrix in `order_state_transitions`, customer/chef cancellation cutoffs, auto-expiry transitions for unpaid/unverified orders, and chef rejection handling.

### D.2 Manual UPI Payment State Machine (Proposed Stage 1)

Distinct from any future `PaymentProvider` gateway state machine:

```text
initiated ──▶ submitted ──▶ under_review ──▶ verified  (atomic with order -> paid/placed)
    │              │               │
    │              │               └──────▶ rejected
    ▼              ▼
 expired        expired
```

| State          | Meaning                                                                                                   | Permitted Actor |
| -------------- | --------------------------------------------------------------------------------------------------------- | --------------- |
| `initiated`    | Checkout started; server-computed amount locked; customer views configured merchant UPI QR & instructions | System          |
| `submitted`    | Customer submitted unique 12-digit UTR; awaiting admin check (NOT payment confirmation)                   | Customer        |
| `under_review` | Authorised admin (`aal2`) claimed/opened the payment to verify against merchant bank/UPI records          | Admin (`aal2`)  |
| `verified`     | Admin confirmed matching credit in bank/UPI records; atomically triggers order transition to paid/placed  | Admin (`aal2`)  |
| `rejected`     | Admin found UTR invalid, mismatched, or unverifiable against bank/UPI records                             | Admin (`aal2`)  |
| `expired`      | Payment timed out before verification                                                                     | System          |

**Critical concurrency & integrity controls:**

- Verification (`under_review` → `verified` or `rejected`) must execute inside a database transaction locking the `payments` row with `SELECT ... FOR UPDATE`, ensuring two concurrent admins cannot both confirm or mix confirm/reject on the same payment.
- Duplicate UTR prevention enforced via database constraint.
- **Unresolved policy decisions (`PENDING BUSINESS APPROVAL`):**
  - Payment initiation-to-submission timeout duration (`expired` threshold).
  - Submission-to-verification SLA and expiry behaviour.
  - Whether a `rejected` payment permits customer UTR resubmission on the same order (and max attempts), or requires a new order/re-initiation.
  - Operational handling of late customer payments arriving after order expiry and unverifiable transactions.

### D.3 Manual Refund State Machine (Approved)

Strictly manual four-state FSM — **no automated refund workers, no automated provider refund retries, no external refund API automation**:

```text
requested ──▶ approved ──▶ processed
    │
    └───────▶ rejected
```

- Every refund must reference the original `orders` and `payments` record and store amount (integer paise), reason, status, acting admin (`aal2`), timestamps, and notes.
- Only authorised admins (`aal2`) may approve, process, or reject refunds.
- Duplicate approved/processed refunds prevented; cumulative approved refunds for an order must never exceed the verified payment amount.
- Every state transition is recorded in `audit_logs`.

---

## E. Inventory Conservation

- Stock reservation occurs atomically using deterministic row locking (`SELECT ... FOR UPDATE` ordered deterministically across `menu_schedule_items` IDs to prevent deadlocks).
- Every reservation recorded in `inventory_movements` carries a unique movement reference (`order_id` + movement type/line key) for idempotency.
- Conservation invariant: reserved units can only transition to fulfilled or released, never released twice (`no double release`), and release is restricted to approved cancellation/expiry transitions.
- **`REQUIRES TECHNICAL VALIDATION`:** Exact movement enum values, partial-fulfilment handling (if any), and exact database constraint/trigger implementation from V4.

---

## F. Financial Ledger

The ledger uses a two-table append-only double-entry structure: `ledger_journals` + `ledger_entries` (balanced debits = credits, integer paise only, zero updates/deletes; corrections via reversing entries only).

### 9 Established Accounts

| #   | Account                       | Role                                                                                                                | Stage-1 Status                      |
| --- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| 1   | `PG_CLEARING`                 | Automated payment gateway receivable/clearing                                                                       | **Dormant** (Stage 2 gateways only) |
| 2   | `PLATFORM_BANK`               | Platform bank account (**proposed target for verified Stage-1 direct manual UPI receipts**, subject to CA approval) | **Active (Proposed)**               |
| 3   | `KITCHEN_PAYABLE`             | Liability owed to kitchens                                                                                          | Active                              |
| 4   | `CUSTOMER_REFUND_PAYABLE`     | Liability for approved customer refunds awaiting manual processing                                                  | Active                              |
| 5   | `TAX_PAYABLE`                 | GST / statutory tax liabilities (`PENDING BUSINESS APPROVAL` / CA review)                                           | `PENDING BUSINESS APPROVAL`         |
| 6   | `PLATFORM_COMMISSION_REVENUE` | Platform commission revenue                                                                                         | `PENDING BUSINESS APPROVAL`         |
| 7   | `DELIVERY_FEE_REVENUE`        | Delivery fee revenue                                                                                                | `PENDING BUSINESS APPROVAL`         |
| 8   | `GATEWAY_FEE_EXPENSE`         | Automated payment gateway fee expense                                                                               | **Dormant** (Stage 2 gateways only) |
| 9   | `PLATFORM_ABSORPTION_EXPENSE` | Platform-absorbed promotional/fee shortfalls                                                                        | `PENDING BUSINESS APPROVAL`         |

- **Strict Stage-1 separation:** Direct manual UPI receipts MUST NOT post to `PG_CLEARING`. `PG_CLEARING`, `GATEWAY_FEE_EXPENSE`, and automated gateway settlement flows remain dormant until Stage-2 `PaymentProvider` integration.
- **Unresolved accounting & tax rules (`REQUIRES TECHNICAL VALIDATION` & `PENDING BUSINESS APPROVAL` — CA Review):** Exact journal posting matrices at payment verification vs. order delivery vs. payout vs. refund, GST rates/applicability (including GST on commission and TCS/Section 9(5) obligations), kitchen settlement formulas, and financial-year invoice issuance timing (`invoice_counters`).

---

## G. Runtime Configuration

Central configuration service: `src/server/domains/operations/config.service.ts` backed by `runtime_configs` and versioned in `runtime_config_versions`.

| Proposed Key Category     | Example Key (`REQUIRES TECHNICAL VALIDATION`)                    | Value Type & Validation                                  | Access Classification                                                | Update Authorisation |
| ------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------- | -------------------- |
| Application identity      | `app.name`, `app.support_email`                                  | Non-empty string / email                                 | `public`                                                             | Admin (`aal2`)       |
| Branding                  | `branding.logo_url`, `branding.theme_color`                      | HTTPS URL / hex string                                   | `public`                                                             | Admin (`aal2`)       |
| Active localities         | `localities.active_ids`                                          | UUID array (`PENDING BUSINESS APPROVAL`)                 | `public`                                                             | Admin (`aal2`)       |
| Payment QR configuration  | `payment.upi.qr_image_url`, `payment.upi.merchant_vpa`           | Validated URL / VPA string                               | `server-only` / `sensitive` (VPA access-controlled; never hardcoded) | Admin (`aal2`)       |
| Merchant UPI instructions | `payment.upi.instructions`, `payment.upi.expiry_minutes`         | Bounded string / positive int                            | `server-only` (rendered on authenticated checkout only)              | Admin (`aal2`)       |
| Delivery settings         | `delivery.fee_paise`, `delivery.min_order_paise`                 | Non-negative integer paise (`PENDING BUSINESS APPROVAL`) | `server-only`                                                        | Admin (`aal2`)       |
| Order cutoffs             | `orders.default_cutoff_ist`                                      | `HH:MM` IST string (`Asia/Kolkata`)                      | `server-only`                                                        | Admin (`aal2`)       |
| Commission settings       | `commission.default_bps`                                         | Basis points int (`PENDING BUSINESS APPROVAL`)           | `sensitive`                                                          | Admin (`aal2`)       |
| Notification settings     | `notifications.telegram.ops_chat_id`, `notifications.email.from` | String / chat ID                                         | `sensitive` / `server-only`                                          | Admin (`aal2`)       |
| Feature flags             | `features.manual_upi_enabled`, `features.stage2_pg_enabled`      | Boolean map (`stage2_pg_enabled = false`)                | `server-only`                                                        | Admin (`aal2`)       |
| Operational thresholds    | `ops.max_utr_resubmissions`, `ops.low_stock_threshold`           | Positive int (`PENDING BUSINESS APPROVAL`)               | `server-only`                                                        | Admin (`aal2`)       |

---

## H. Security Architecture

- **Authentication vs. Authorisation:** Supabase Auth handles identity (intended direction: Google OAuth, Email OTP; `+91` phone number capture is operational metadata only and NOT phone verification). Application authorisation lives in `src/server/auth/authorize.ts` performing live DB checks (`profiles.is_active`, `user_roles`). Never trust `user_metadata`.
- **Dual-Layer Admin MFA:** Administrative routes, Server Actions, and admin RLS policies require `aal2` MFA assurance (`auth.jwt() ->> 'aal' = 'aal2'`).
- **RLS Parity:** Every table enables Row Level Security matching `authorize()` rules as a second security boundary.
- **Session Expiry & Revocation Limitations:** 15-minute JWT expiry with refresh-token rotation and global sign-out. **Documented limitation:** Global sign-out revokes refresh tokens, not already-minted JWTs prior to expiry, and **Supabase Realtime does not support instantaneous revocation of existing WebSocket connections** (reconnections are rejected once tokens expire/fail).
- **Minimal Realtime Payloads:** Realtime channels emit ID-only notifications (e.g., `order_id`, `payment_id`); clients refetch authoritative authorised views from the server.
- **Server/Client & Service-Role Isolation:** `SUPABASE_SERVICE_ROLE_KEY` restricted strictly to server-only system modules/ops scripts; `import "server-only"` enforced across server layers (excluding `src/server/actions/**`); executable `'use client'` direct/transitive check enforced via `pnpm check:boundaries`.
- **Private KYC Storage & Signed URLs:** KYC documents stored in private Supabase buckets, accessed exclusively via short-lived server-generated signed URLs after `authorize()` + ownership/admin checks.
- **Image Upload Security (Mandatory):** All food photo and KYC uploads MUST run **server-side validation** (MIME/magic-byte verification, file-size limits, dimension checks) and **server-side EXIF/metadata stripping (including GPS coordinate removal)** before persistence. Client-side compression and client-side EXIF stripping are UX/bandwidth optimisations only and NEVER security controls.
- **Payment Integrity & Idempotency:** Server-computed paise totals only; UTR submission never verifies payment; atomic `FOR UPDATE` admin verification; unique UTR constraints; Stage-2 webhook signature verification + `webhook_events` idempotency.
- **Rate Limiting:** Required on auth, UTR submission, and checkout endpoints (`REQUIRES TECHNICAL VALIDATION` for implementation choice).
- **Audit Logs & Environment Separation:** Immutable `audit_logs`; `.env.local` excluded from Git; secrets never prefixed with `NEXT_PUBLIC_`.

---

## I. PWA & SEO

- **Mobile-first responsive design:** 360px base layout, 44px touch targets (48px Chef operational actions), `Plus Jakarta Sans` + `Inter` via `next/font/google` (`display: 'swap'`).
- **PWA:** Web manifest (`manifest.json` / `app/manifest.ts`), service worker with offline shell and safe static-asset caching. **Hard security/correctness rule:** Never cache transactional routes (cart, checkout, order status, payment status, admin queues) in the service worker.
- **SEO:** Public catalog and kitchen pages server-side rendered (SSR) via Next.js App Router with dynamic `Metadata`, explicit canonical URLs, JSON-LD structured data, dynamic `sitemap.xml`, and `robots.txt` disallowing private/transactional routes. Core Web Vitals targets: LCP ≤ 2.5s, INP ≤ 200ms (`REQUIRES TECHNICAL VALIDATION` for exact Stage-1 monitoring setup), CLS ≤ 0.1.

---

## J. Stage-1 to Stage-2 Evolution Triggers

| Area               | Stage 1                   | Trigger for Stage 2 (`PENDING BUSINESS APPROVAL`)          | Stage-2 Direction                                                                 |
| ------------------ | ------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **Payments**       | `ManualUpiPaymentMethod`  | Manual admin verification volume / conversion impact       | Enable `PaymentProvider` (Razorpay / Cashfree) + `PG_CLEARING` + `webhook_events` |
| **Notifications**  | Telegram Bot + Resend     | Customer delivery-alert scale & WhatsApp business approval | Meta WhatsApp Cloud API adapter behind `NotificationChannel`                      |
| **Orders / Plans** | Single scheduled meals    | Repeat customer demand                                     | Meal subscriptions / recurring schedules                                          |
| **Delivery**       | Chef/ops coordinated      | Multi-rider dispatch volume                                | Dedicated `delivery` role workflows                                               |
| **Settlements**    | Admin-reviewed payouts    | Kitchen count / weekly volume                              | Automated settlement calculations & payout triggers                               |
| **Geography & BI** | Single/initial pilot zone | Pilot unit-economics sign-off                              | Multi-locality expansion + dedicated analytics                                    |
