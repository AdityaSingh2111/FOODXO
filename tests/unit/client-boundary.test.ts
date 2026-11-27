// tests/unit/client-boundary.test.ts
// Automated tests exercising the executable 'use client' boundary checker
// at scripts/check-client-boundaries.mjs against realistic temporary project trees.

import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { join } from "path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { checkClientBoundaries } from "../../scripts/check-client-boundaries.mjs";

const FIXTURE_ROOT = join(process.cwd(), "tests", "unit", "__fixtures__", "boundary");

function writeFixtureFile(relativePath: string, content: string): void {
  const fullPath = join(FIXTURE_ROOT, relativePath);
  mkdirSync(join(fullPath, ".."), { recursive: true });
  writeFileSync(fullPath, content, "utf8");
}

describe("'use client' Server/Client boundary enforcement", () => {
  beforeEach(() => {
    if (existsSync(FIXTURE_ROOT)) {
      rmSync(FIXTURE_ROOT, { recursive: true, force: true });
    }

    writeFixtureFile(
      "src/lib/utils/format.ts",
      `export function formatPaise(paise: number): string {\n  return \`₹\${(paise / 100).toFixed(2)}\`;\n}\n`
    );

    writeFixtureFile(
      "src/server/data/repositories/orders.repository.ts",
      `import "server-only";\nexport function findOrder(id: string): { id: string } {\n  return { id };\n}\n`
    );

    writeFixtureFile(
      "src/server/domains/orders/order.service.ts",
      `import "server-only";\nimport { findOrder } from "@/server/data/repositories/orders.repository";\nexport function getOrderSummary(id: string) {\n  return findOrder(id);\n}\n`
    );

    writeFixtureFile(
      "src/server/actions/order.actions.ts",
      `"use server";\nimport { getOrderSummary } from "@/server/domains/orders/order.service";\nexport async function fetchOrderAction(id: string) {\n  return getOrderSummary(id);\n}\n`
    );
  });

  afterEach(() => {
    if (existsSync(FIXTURE_ROOT)) {
      rmSync(FIXTURE_ROOT, { recursive: true, force: true });
    }
  });

  it("PASSING: allows a 'use client' module importing client-safe utilities and valid Server Actions", () => {
    writeFixtureFile(
      "src/components/ui/OrderWidget.tsx",
      `"use client";\nimport { formatPaise } from "@/lib/utils/format";\nimport { fetchOrderAction } from "@/server/actions/order.actions";\nexport function OrderWidget() {\n  return { formatPaise, fetchOrderAction };\n}\n`
    );

    const result = checkClientBoundaries(FIXTURE_ROOT);
    expect(result.ok).toBe(true);
    expect(result.checkedCount).toBe(1);
    expect(result.violations).toHaveLength(0);
  });

  it("FAILING: rejects a 'use client' module directly importing a server repository", () => {
    writeFixtureFile(
      "src/components/ui/DirectLeak.tsx",
      `"use client";\nimport { findOrder } from "@/server/data/repositories/orders.repository";\nexport function DirectLeak() {\n  return findOrder("ord_1");\n}\n`
    );

    const result = checkClientBoundaries(FIXTURE_ROOT);
    expect(result.ok).toBe(false);
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0]?.resolvedPath).toBe(
      "server/data/repositories/orders.repository.ts"
    );
  });

  it("FAILING: rejects a 'use client' module transitively importing a server domain via shared utils", () => {
    writeFixtureFile(
      "src/lib/utils/leaky.ts",
      `import { getOrderSummary } from "@/server/domains/orders/order.service";\nexport function leakyHelper(id: string) {\n  return getOrderSummary(id);\n}\n`
    );

    writeFixtureFile(
      "src/components/ui/TransitiveLeak.tsx",
      `"use client";\nimport { leakyHelper } from "@/lib/utils/leaky";\nexport function TransitiveLeak() {\n  return leakyHelper("ord_1");\n}\n`
    );

    const result = checkClientBoundaries(FIXTURE_ROOT);
    expect(result.ok).toBe(false);
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0]?.importChain).toContain("@/lib/utils/leaky");
    expect(result.violations[0]?.resolvedPath).toBe("server/domains/orders/order.service.ts");
  });

  it("FAILING: rejects a 'use client' module transitively importing a module marked with 'server-only'", () => {
    writeFixtureFile(
      "src/lib/utils/serverOnlyWrapper.ts",
      `import "server-only";\nexport const secretHelper = () => "secret";\n`
    );

    writeFixtureFile(
      "src/components/ui/ServerOnlyLeak.tsx",
      `"use client";\nimport { secretHelper } from "@/lib/utils/serverOnlyWrapper";\nexport function ServerOnlyLeak() {\n  return secretHelper();\n}\n`
    );

    const result = checkClientBoundaries(FIXTURE_ROOT);
    expect(result.ok).toBe(false);
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0]?.resolvedPath).toBe("server-only");
  });

  it("FAILING: rejects a 'use client' module importing a Server Action that misapplies 'server-only'", () => {
    writeFixtureFile(
      "src/server/actions/broken.actions.ts",
      `"use server";\nimport "server-only";\nexport async function brokenAction() {\n  return true;\n}\n`
    );

    writeFixtureFile(
      "src/components/ui/BrokenActionCaller.tsx",
      `"use client";\nimport { brokenAction } from "@/server/actions/broken.actions";\nexport function BrokenActionCaller() {\n  return brokenAction;\n}\n`
    );

    const result = checkClientBoundaries(FIXTURE_ROOT);
    expect(result.ok).toBe(false);
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0]?.resolvedPath).toBe("server/actions/broken.actions.ts");
  });
});
