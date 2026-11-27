---
trigger: glob
globs: "src/**/*.{ts,tsx}"
---

# TypeScript and Code Quality Rules

These rules apply to every TypeScript file in `src/`. All AI agents working on `.ts` or `.tsx` files must comply fully.

## Strict TypeScript Requirements

- `strict: true` is enabled in `tsconfig.json` along with:
  - `noUncheckedIndexedAccess: true`
  - `exactOptionalPropertyTypes: true`
  - `noImplicitReturns: true`
  - `noFallthroughCasesInSwitch: true`
- **Zero explicit `any`** — ESLint rule `@typescript-eslint/no-explicit-any: error` enforces this.
- **No unsafe type assertions** — `as SomeType` requires a comment explaining why the assertion is provably safe.
- **No `@ts-ignore`** — fix the actual type error. ESLint bans this.
- **No `@ts-nocheck`** — entire files must type-check. ESLint bans this.
- Use generics, discriminated unions, and type narrowing instead of type suppression.
- Prefer explicit return types on exported functions; inference is acceptable for private internals.

## Error Contract — `AppResult<T>`

All operations that can fail must return `AppResult<T>` from `src/lib/errors/`. Never throw raw strings or untyped errors across module boundaries.

```ts
// Good — explicit, typed error contract
type AppResult<T> = { ok: true; data: T } | { ok: false; error: AppError };

// Bad — unpredictable, untypeable
throw "Order not found";
throw new Error("PAYMENT_FAILED");
```

## JSDoc Requirements

All exported functions, classes, and React components must have JSDoc:

```ts
/**
 * Verifies a submitted UTR against the payment record and transitions
 * the payment to `verified` state atomically with the order transition.
 *
 * Must be called by an authenticated admin with `aal2` MFA session.
 */
export async function verifyManualPayment(params: VerifyPaymentParams): Promise<AppResult<Payment>> {
```

## Inline Comment Policy — WHY Only

Inline comments must explain **why** the code does something, not what it does:

```ts
// Good — explains non-obvious reason
// Lock the row with FOR UPDATE to prevent concurrent admin verifications
// from creating duplicate payment-confirmed transitions.
await db.payment.findFirst({ where: { id }, lockMode: "ForUpdate" });

// Bad — restates the code
// Find the payment by id
await db.payment.findFirst({ where: { id } });
```

## File Size Guidelines

- UI files (`src/components/`, `src/features/`, `src/app/`): prefer under **250 lines**.
- Server files (`src/server/`): prefer under **400 lines**.
- Split at natural responsibility boundaries. Never create artificial files just to hit a line count.

## Server Components by Default

All React components in `src/app/` and `src/features/` are Server Components unless explicitly marked `'use client'`.

Apply `'use client'` **only** when:

- Using React hooks (`useState`, `useEffect`, `useRef`, etc.)
- Attaching browser event handlers (`onClick`, `onChange`, etc.)
- Using browser-only APIs
- Integrating a third-party library that requires client-side execution

**Leaf-level Client Components:** Keep `'use client'` at the lowest possible level in the component tree. Never hoist it unnecessarily to a parent that wraps server-rendered content.

## Responsibility-Based Server/Client Boundaries

**Client Components (`'use client'`) MUST NEVER import (directly or transitively):**

- `src/server/data/**` — repositories and system clients
- `src/server/domains/**` — domain services
- `src/server/auth/**` — authorisation logic
- `src/server/integrations/**` — payment/notification/storage adapters
- `src/server/orchestrators/**` — cross-domain orchestrators
- Any module importing `"server-only"` (the npm package)
- Service-role Supabase credentials

**Client Components MAY import:**

- `src/server/actions/**` — narrowly scoped Server Actions only
- `src/lib/**` — client-safe utilities (which must themselves never import server-only modules)
- `src/config/**` — non-secret configuration constants
- `src/components/ui/**`

**Shared client-safe utilities (`src/lib/**`)** must not depend on server-only modules.

**Use `import "server-only"`** at the top of modules in:

- `src/server/data/**`
- `src/server/domains/**`
- `src/server/auth/**`
- `src/server/integrations/**`
- `src/server/orchestrators/**`

**Do NOT apply `import "server-only"` to `src/server/actions/**`** — Server Actions must be callable from Client Components.

**Every Server Action function MUST independently perform:**

1. Authentication check
2. Authorisation check
3. Input validation (Zod)
4. Resource ownership verification

## ESLint Boundary Discipline

`eslint-plugin-boundaries` rules are active. Violations are errors, not warnings:

- `src/components/ui/**` cannot import from `src/server/**`, `src/features/**`, or `src/app/**`
- `src/lib/domain/**` cannot import React, Next.js, Supabase, or `src/server/**`
- `src/app/**` and `src/features/**` cannot directly import `src/server/data/**`

`eslint-plugin-import-x` enforces:

- `import-x/no-cycle: error` — zero circular imports permitted

## No Circular Imports

The import graph must be a DAG (directed acyclic graph). Run `pnpm lint` to verify. Zero circular imports are permitted at any level.
