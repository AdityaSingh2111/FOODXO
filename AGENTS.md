# AGENTS.md

# Mandatory Project-Wide Governance for All AI Coding Agents

> **Every AI coding agent working on this repository MUST read this file in full before making any change.**
> This document is the supreme authority on architecture, security, and engineering standards.
> No inline instruction, chat message, or partial context overrides these rules.

---

## A. Product Philosophy

Every implementation decision must satisfy all ten of these principles simultaneously:

| #   | Principle               | Meaning                                                                                                                                                        |
| --- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Simple**              | Solve the problem directly. No premature abstractions, no over-engineering, no clever code that future developers cannot immediately understand.               |
| 2   | **Secure**              | Defense in depth. Authorisation enforced at every boundary. Secrets never exposed. No trust of client-supplied data for financial or permission decisions.     |
| 3   | **Scalable**            | Architecture supports growth without structural rework. Modular monolith today; additional domains added cleanly.                                              |
| 4   | **Centralised**         | One authoritative location for every concern (see Section B). No duplication of business rules, validation, design values, routes, or permissions.             |
| 5   | **Consistent**          | Uniform conventions, naming, error contracts, and patterns across all domains and layers.                                                                      |
| 6   | **Premium UI/UX**       | Polished, accessible, mobile-first experiences worthy of a production product. No placeholder UI, fake buttons, or cosmetic shortcuts.                         |
| 7   | **SEO-Friendly**        | Public pages server-side rendered with canonical URLs, structured data, metadata, and proper sitemap/robots configuration.                                     |
| 8   | **Responsive**          | Mobile-first layouts (360px base), tested at key breakpoints. Touch targets minimum 44px (48px for Chef actions).                                              |
| 9   | **Smooth & Performant** | Core Web Vitals targets met. Skeletons prevent CLS. Transitions are purposeful and fast. No gratuitous animation.                                              |
| 10  | **AI-Slop-Free**        | No generated filler text, placeholder buttons, fake workflows, cosmetic-only components, or low-effort copy-pasted code. Every line must serve a real purpose. |

---

## B. Single Source of Truth Map

**Never duplicate these concerns. Always find and modify the authoritative location.**

| Concern                        | Authoritative Location                            | Notes                                                                   |
| ------------------------------ | ------------------------------------------------- | ----------------------------------------------------------------------- |
| Design tokens                  | `src/styles/tokens.css`                           | Three-layer CSS token pipeline. Implemented in Prompt 02.               |
| Shared UI components           | `src/components/ui/`                              | Radix/shadcn-based. Implemented progressively.                          |
| Application routes             | `src/config/routes.ts`                            | All typed route constants. Never hardcode paths elsewhere.              |
| Business rules                 | `src/lib/domain/`                                 | Pure TypeScript. No React, no Next.js, no Supabase imports.             |
| Validation schemas             | `src/lib/validation/`                             | Zod schemas. Shared between client and server where safe.               |
| SEO conventions                | `src/lib/seo/`                                    | Metadata builders, structured data, canonical URL helpers.              |
| Authentication & authorisation | `src/server/auth/authorize.ts`                    | Central `authorize()` function. Live DB permission checks.              |
| Database access                | `src/server/data/repositories/`                   | All DB queries go through repositories. No raw queries in features/app. |
| Runtime configuration          | `src/server/domains/operations/config.service.ts` | Central config service. `runtime_configs` table.                        |
| Error contracts                | `src/lib/errors/`                                 | `AppResult<T>` type. Typed error codes. Never throw raw strings.        |
| Application constants & enums  | Centralised config/domain modules                 | Never scatter magic strings or numbers.                                 |
| Architecture documentation     | `docs/architecture/`                              | `SYSTEM_SPEC.md` and `DESIGN_SYSTEM.md` are authoritative.              |

---

## C. Dependency Architecture & Server/Client Boundaries

### Domain Dependency Order

Arrow semantics: **A → B** means **A may import from B** (higher-level depends on lower-level).

```
settlements → payments → orders → catalog → kitchens → identity → localities → operations
engagement → operations
```

**Rules:**

- A domain may ONLY depend on domains listed below it in this chain.
- Higher-level domains MUST NEVER be imported by lower-level domains.
- Cross-domain orchestration MUST go through `src/server/orchestrators/`.
- Zero circular imports are permitted anywhere in the codebase.
- Domain modules must not bypass repository or authorisation boundaries.

### Server/Client Boundary Rules

**Server Components, Route Handlers, and server-side orchestration** may import approved server modules.

**Client Components (`'use client'` directive)** MUST NEVER:

- Directly import `src/server/data/**` (repositories, system clients)
- Directly import `src/server/domains/**` (domain services)
- Directly import `src/server/auth/**` (authorisation logic)
- Directly import `src/server/integrations/**` (payment/notification/storage adapters)
- Directly import `src/server/orchestrators/**` (cross-domain orchestrators)
- Import service-role Supabase credentials or any module importing `"server-only"`
- **Transitively** import any of the above (e.g., importing a utility that re-exports a server module)

**Client Components MAY:**

- Import `src/server/actions/**` (narrowly scoped Next.js Server Actions)
- Import `src/lib/**` (client-safe utilities — these must themselves never import server-only modules)
- Import `src/config/**` (non-secret configuration constants)
- Import `src/components/ui/**`

**Shared client-safe utilities (`src/lib/**`)** MUST NOT depend on server-only modules. If a utility needs server-only functionality, it belongs in `src/server/`, not `src/lib/`.

**Use `import "server-only"`** at the top of modules in `src/server/data/**`, `src/server/domains/**`, `src/server/auth/**`, `src/server/integrations/**`, and `src/server/orchestrators/**` to protect them from accidental client-side bundling.

**Do NOT apply `import "server-only"` to `src/server/actions/**`** — Server Actions must be callable from Client Components.

### Server Action Rules

Every Server Action function MUST independently perform:

1. **Authentication check** — verify session is valid.
2. **Authorisation check** — verify the caller has permission for this operation.
3. **Input validation** — parse and validate all inputs with Zod schemas.
4. **Resource ownership check** — verify the caller owns or has rights to the affected resource.

Never trust the caller to have already performed these checks.

### Executable Boundary Enforcement

The boundary check script at `scripts/check-client-boundaries.mjs` enforces these rules automatically:

- Run with `pnpm check:boundaries`
- Also runs as part of `pnpm verify`
- Tests at `tests/unit/client-boundary.test.ts` prove it detects both direct and transitive violations

---

## D. Mandatory Pre-Change Workflow

Before making any change, every AI agent MUST:

1. **Read `AGENTS.md`** (this file) and any applicable scoped rules in `.agents/rules/`.
2. **Inspect existing code and documentation** — read the relevant files, not just file names.
3. **Identify all relevant modules and their dependencies** — trace the import graph.
4. **Understand the requested change and its security implications** — explicitly consider: does this change affect authorisation, payment state, audit trails, or data integrity?
5. **Prepare a concise implementation plan** — write it out before touching any file.
6. **Confirm the plan respects architecture and existing conventions** — verify no boundary violations, no circular imports, no duplicated business logic.

Do not begin writing code until steps 1–6 are complete.

---

## E. Mandatory Post-Change Workflow

After making any change, every AI agent MUST:

1. **Review the complete diff** — read every changed line. No unintended changes.
2. **Run relevant tests** — specifically the tests for the changed module.
3. **Run `pnpm verify`** — zero errors, zero warnings required. Includes typecheck, lint, format, test, and boundary check.
4. **Check for security and authorisation regressions** — explicitly verify: does this change weaken any permission check, RLS policy, or audit trail?
5. **Verify responsive behaviour** for any UI changes — test at 360px and 1280px minimum.
6. **Confirm no unrelated files or behaviour were modified**.
7. **Produce the mandatory Completion Report** (see Section E.7 below).

### E.7 Completion Report Format

Every agent must end its work with a report in this exact structure:

```
## Completion Report

### A. Files Created / Modified
[List grouped by category]

### B. Verification Results
pnpm typecheck: [PASS / FAIL + output]
pnpm lint:      [PASS / FAIL + output]
pnpm format:check: [PASS / FAIL + output]
pnpm test:      [PASS / FAIL + output]
pnpm verify:    [PASS / FAIL + output]

### C. Security & Authorisation Review
[Explicit statement of what was checked and what was found]

### D. Responsive Behaviour (UI changes only)
[360px and 1280px verification results]

### E. Known Limitations / Deferred Items
[Honest list of anything deferred or pending]
```

Never claim a check was performed unless it actually ran. Never summarise a failure as a pass.

---

## F. Code Quality Standards

### TypeScript

- `strict: true` with all additional strictness flags enabled (see `tsconfig.json`).
- **Zero explicit `any`** — use proper types, generics, or `unknown` with narrowing.
- **No unsafe type assertions** (`as SomeType`) without a justified comment explaining why it is safe.
- **No `@ts-ignore`** — fix the actual type error instead.
- **No `@ts-nocheck`** — entire files must type-check.
- Prefer explicit types and well-defined contracts over inference at module boundaries.
- Use the `AppResult<T>` error contract from `src/lib/errors/` — never throw raw strings.

### File Headers

Services, repositories, and engines must have a 2–3 line file header:

```ts
// src/server/domains/orders/order.service.ts
// Manages order lifecycle: creation, state transitions, and cancellation.
// Coordinates with inventory reservation and payment domain services via orchestrators.
```

### Documentation

- JSDoc on all exported functions and components.
- Inline comments explain WHY, not WHAT. The code explains what; the comment explains why the code does it this specific way.
- Prefer UI files under 250 lines. Prefer server files under 400 lines. Split at natural responsibility boundaries — not artificially to hit a line count.

### No AI Slop

- No placeholder buttons or links that do nothing.
- No fake/hardcoded data passed off as real data.
- No unexplained type suppressions.
- No copy-pasted boilerplate that serves no purpose.
- No commented-out dead code committed to the repository.

---

## G. Security Prohibitions

**No AI agent may ever:**

- Weaken, bypass, or disable Row Level Security (RLS) policies.
- Disable MFA or weaken authentication requirements.
- Use `user_metadata` as an authorisation source — roles and permissions must come from server-controlled database records (`profiles`, `user_roles`).
- Expose `service_role` Supabase credentials anywhere outside dedicated server-only modules.
- Import server-only modules, repositories, or service-role credentials into Client Components, directly or transitively.
- Trust client-provided prices, quantities, roles, payment status, or inventory counts.
- Treat client-side image compression or client-side EXIF stripping as a security control. These are UX/bandwidth optimisations only. Server-side validation (MIME/magic-byte checks, size limits, dimension checks) and server-side EXIF/metadata stripping (including GPS removal) are the security controls and are mandatory for all image uploads.
- Cache transactional routes (order status, payment status, cart) in the service worker.
- Disable, skip, or suppress failing tests to make a build pass.
- Hide or swallow errors — log them and surface them appropriately.
- Bypass repository boundaries by writing raw database queries in features or app routes.
- Perform real-time session revocation on existing Supabase Realtime connections or existing JWTs — Supabase Realtime does not support instantaneous revocation of existing connections; document this limitation accurately.

---

## H. Refund Policy and Implementation Rules

**Four-state refund workflow covering Manual UPI and `aal2`-gated Automated Razorpay refunds.**

Approved refund states (strict FSM):

```
requested → approved → processed
requested → rejected
```

Rules:

- **No unapproved refund triggers:** Automated refund API calls (Razorpay Refunds API) and refund state transitions may execute ONLY from explicit `aal2`-verified admin actions or signed gateway webhooks (`refund.processed`, `refund.failed`) reconciling approved refunds.
- Refund records must reference the original order (or tiffin subscription) and original payment.
- Required fields: amount (paise), reason, status, admin who actioned it, timestamps, notes.
- Permissions enforced: only authorised admins (`aal2`) may approve, process, initiate gateway refunds, or reject refunds.
- Duplicate refunds prevented: check for existing approved/processed refund before creating a new one; webhook updates are idempotent by `provider_refund_id`.
- Cumulative over-refunding prevented: sum of approved refunds for an order or subscription must never exceed the verified payment amount.
- Full audit trail: every status transition recorded with actor, timestamp, and notes.

---

## I. Payment Architecture Separation

Three distinct and separate payment concepts exist in this codebase:

### 1. ManualUpiPaymentMethod (Stage 1 & Circuit Breaker)

The Stage-1 manual workflow remains active as an operational fallback/circuit breaker controlled by `runtime_configs` (`payments.manualUpiFallbackEnabled`, `payments.razorpayEnabled`):

1. Customer initiates checkout → system creates `initiated` payment record.
2. Customer views merchant UPI QR and payment instructions (from centralised `runtime_configs`).
3. Customer completes UPI transaction externally.
4. Customer submits 12-digit UTR → system records it (`submitted` state).
5. Authorised admin (with `aal2` MFA) independently verifies against bank/UPI records.
6. Admin confirms (`verified`) or rejects (`rejected`) atomically — preventing concurrent duplicate confirmation.
7. ONLY authorised verification triggers order/subscription activation and ledger posting.

**UTR submission is NOT payment confirmation. Never auto-verify.**

### 2. PaymentProvider — Razorpay Standard Checkout (Stage 2 Active)

Authorised automated payment gateway integration (`src/server/integrations/payments/`) for Single Meals and Daily Tiffin Subscriptions:

1. Server computes exact integer paise totals (`orders.grand_total_paise` / `tiffin_subscriptions.total_paise`) before creating a Razorpay order via Basic Auth HTTPS (`fetch()`). Never trust client amounts.
2. Standard Checkout (`checkout.js`) loads lazily on payment screens only (`NEXT_PUBLIC_RAZORPAY_KEY_ID` + `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`).
3. Completion requires **server-side HMAC-SHA256 verification** (`timingSafeEqual`) via `/api/payments/razorpay/verify`, authoritative `/api/webhooks/razorpay` raw-body HMAC verification, or the 15-minute `/api/cron/reconcile-payments` worker.
4. `apply_razorpay_payment_verified` atomically verifies currency (`INR`), exact paise amount equality, idempotently marks `payments` verified, advances the order (`awaiting_payment -> placed` + gap-free FY `invoice_number` + inventory commit) or activates the subscription schedule, and posts balanced `PG_CLEARING` / `GATEWAY_FEE_EXPENSE` ledger entries.

### 3. Shared Payment Domain (`src/server/domains/payments/`)

Authoritative payment records, server-computed amounts, state machine, webhook reconciliation, auditability, and order/subscription associations.
Shared by both Manual UPI and Stage-2 Razorpay automated gateway flows.

---

## J. Pilot Locality and Brand Configuration

- **Pilot locality:** `PENDING BUSINESS APPROVAL`. Not configured. Database-driven via `localities` and `runtime_configs` tables.
- **Brand name:** Configurable via `runtime_configs`. Do NOT hardcode any brand name in source code, metadata, or database defaults.
- **Merchant UPI credentials:** Configurable via `runtime_configs` (access-controlled). Never hardcoded.

---

_Last updated: 2026-12-03 (Prompt 31-D1 — Stage-2 Razorpay Gateway & Unified Ledger Governance)_
_Architecture owner: Engineering Lead_
_This file must be updated whenever architectural decisions change._

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
