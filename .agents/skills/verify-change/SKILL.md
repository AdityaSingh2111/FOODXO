---
name: verify-change
description: Mandatory post-change verification procedure running pnpm verify, affected tests, RLS/authorisation parity checks, responsive checks, security self-audit, diff review, and Completion Report generation.
---

# Verify Change Skill

## Overview

This skill is the mandatory post-change verification procedure for all AI agents working on the Homemade Food Marketplace codebase. Run this skill in full after every change before submitting or reporting completion.

**Never claim a check was performed unless it actually ran. Never summarise a failure as a pass.**

---

## Step 1 — Run the Full Verification Suite

Execute `pnpm verify` from the project root. This runs in sequence:

1. `pnpm typecheck` — TypeScript compilation check (`tsc --noEmit`)
2. `pnpm lint` — ESLint with `--max-warnings=0` (zero warnings permitted)
3. `pnpm format:check` — Prettier format check
4. `pnpm test` — Vitest unit tests
5. `pnpm check:boundaries` — Executable `'use client'` direct/transitive import boundary check

**All five must pass with zero errors and zero warnings.**

If any step fails:

1. Read the actual error output — do not guess at the cause.
2. Fix the underlying issue. Do not suppress or ignore errors.
3. Re-run `pnpm verify` from the beginning.
4. Repeat until all steps pass.

---

## Step 2 — Run Affected Tests

In addition to the full suite, run the specific test file(s) for the changed module:

```bash
# Run a specific test file
pnpm vitest run tests/unit/[changed-module].test.ts

# Run tests matching a pattern
pnpm vitest run --reporter=verbose -t "pattern matching test name"
```

---

## Step 3 — Inspect RLS and Authorisation Parity

For any change to `supabase/**` or `src/server/**`:

1. **RLS policy check:** Verify that every RLS policy on affected tables matches the server-side authorisation logic in `src/server/auth/authorize.ts`. They must be equivalent — not more permissive, not more restrictive.
2. **Authorisation regression check:** Confirm no permission check was removed, weakened, or bypassed.
3. **Admin `aal2` check:** Verify admin-only operations still require `aal2` MFA both in RLS and in `authorize()`.
4. **Service-role usage:** Confirm service-role credentials are only used in `src/server/data/system/`.

---

## Step 4 — Responsive Layout Verification (UI Changes Only)

For any change to `src/components/`, `src/features/`, or `src/app/` that affects rendered output:

1. **360px viewport** — verify layout is functional and usable at minimum supported mobile width.
2. **1280px viewport** — verify layout is functional at desktop width.
3. **Touch targets** — confirm all interactive elements meet minimum touch target requirements (44px general, 48px Chef actions).
4. **Font sizes** — no text below 14px on mobile.
5. **Overflow** — no horizontal scroll at 360px.

---

## Step 5 — Security Self-Audit

Review the complete diff for the following:

| Check          | Question                                                                              |
| -------------- | ------------------------------------------------------------------------------------- |
| Authorisation  | Did this change remove or bypass any permission check?                                |
| RLS            | Did this change weaken any RLS policy?                                                |
| Secrets        | Did this change expose any secret to the client?                                      |
| `'use client'` | Do any new Client Components transitively import server-only modules?                 |
| Prices/amounts | Does any new code trust client-supplied monetary values?                              |
| Payment state  | Does any code change payment/order status without authorised verification?            |
| Audit trail    | Does this change still write audit log entries for auditable operations?              |
| Image uploads  | Do new upload handlers enforce server-side MIME, size, dimension, and EXIF stripping? |
| UTR processing | Is UTR submission still kept separate from payment confirmation?                      |

If the answer to any check is "yes" or "unsure", stop and resolve it before proceeding.

---

## Step 6 — Full Diff Review

```bash
git diff HEAD
```

Read every changed line. Verify:

- No unintended files were modified.
- No secrets or credentials were accidentally committed.
- No `.env` files (other than `.env.example`) were staged.
- Changes are limited to the scope of the requested task.
- No dead code, commented-out code, or TODO placeholders were introduced.

---

## Step 7 — Produce the Completion Report

After all checks pass, produce the mandatory Completion Report matching Section E.7 of `AGENTS.md`.

**Rules for the Completion Report:**

- Record actual command output — do not paraphrase or estimate.
- If a check failed and you fixed it, include both the failure and the successful re-run.
- Never mark a step as PASS if it produced warnings or errors.
- Never omit a failed check from the report.
