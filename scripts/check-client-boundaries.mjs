#!/usr/bin/env node
/**
 * scripts/check-client-boundaries.mjs
 *
 * Executable static-analysis boundary checker: inspects every module in `src/`
 * containing the `'use client'` directive prologue and verifies it does not
 * directly or transitively import server-only modules or credentials.
 *
 * Wired into `pnpm check:boundaries` and `pnpm verify`.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { dirname, join, relative, resolve } from "path";
import { fileURLToPath, pathToFileURL } from "url";

import ts from "typescript";

const SERVER_ONLY_PATTERNS = [
  /^server\/data\//,
  /^server\/cache\//,
  /^server\/domains\//,
  /^server\/auth\//,
  /^server\/security\//,
  /^server\/adapters\//,
  /^server\/integrations\//,
  /^server\/orchestrators\//,
];

const SERVER_ACTIONS_PATTERN = /^server\/actions\//;
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx"];
const SERVICE_ROLE_IDENTIFIERS = ["SUPABASE_SERVICE_ROLE_KEY"];

/**
 * Recursively collects source files inside a directory.
 */
function collectSourceFiles(dir) {
  const results = [];
  if (!existsSync(dir)) return results;

  for (const entry of readdirSync(dir)) {
    if (entry.startsWith(".") || entry === "node_modules") continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (stat.isFile() && SOURCE_EXTENSIONS.some((ext) => entry.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

/**
 * Parses a file with TypeScript's compiler AST and extracts:
 * - whether it starts with a `'use client'` directive prologue
 * - all module specifiers (static imports, re-exports, dynamic imports, require)
 * - whether it directly references service-role environment credentials
 */
function inspectModule(filePath, content) {
  const scriptKind = filePath.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : filePath.endsWith(".jsx")
      ? ts.ScriptKind.JSX
      : ts.ScriptKind.TS;

  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    scriptKind
  );

  let isClientComponent = false;
  for (const stmt of sourceFile.statements) {
    if (ts.isExpressionStatement(stmt) && ts.isStringLiteralLike(stmt.expression)) {
      if (stmt.expression.text === "use client") {
        isClientComponent = true;
        break;
      }
      continue;
    }
    break;
  }

  const specifiers = [];
  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteralLike(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        specifiers.push(node.arguments[0].text);
      } else if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
        specifiers.push(node.arguments[0].text);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);

  const referencesServiceRole = SERVICE_ROLE_IDENTIFIERS.some((id) => content.includes(id));

  return { isClientComponent, specifiers, referencesServiceRole };
}

/**
 * Resolves `@/*` or relative specifiers to a file inside `srcRoot`.
 */
function resolveModuleSpecifier(specifier, fromFile, srcRoot) {
  if (specifier === "server-only") {
    return { kind: "server-only-package" };
  }

  if (!specifier.startsWith("@/") && !specifier.startsWith(".")) {
    return null;
  }

  const basePath = specifier.startsWith("@/")
    ? join(srcRoot, specifier.slice(2))
    : resolve(dirname(fromFile), specifier);

  const candidates = [
    basePath,
    ...SOURCE_EXTENSIONS.map((ext) => `${basePath}${ext}`),
    ...SOURCE_EXTENSIONS.map((ext) => join(basePath, `index${ext}`)),
  ];

  const match = candidates.find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile()
  );
  return match ? { kind: "file", path: match } : null;
}

function toSrcRelative(filePath, srcRoot) {
  return relative(srcRoot, filePath).replace(/\\/g, "/");
}

function isServerOnlyRelPath(srcRel) {
  return SERVER_ONLY_PATTERNS.some((pattern) => pattern.test(srcRel));
}

/**
 * Traverses the module dependency graph starting from a Client Component and
 * returns the first direct or transitive boundary violation if any exists.
 */
function findBoundaryViolation(filePath, srcRoot, cache, chain = [], visited = new Set()) {
  if (visited.has(filePath)) return null;
  visited.add(filePath);

  let parsed = cache.get(filePath);
  if (!parsed) {
    if (!existsSync(filePath)) return null;
    const content = readFileSync(filePath, "utf8");
    parsed = inspectModule(filePath, content);
    cache.set(filePath, parsed);
  }

  if (parsed.referencesServiceRole) {
    return {
      chain: [...chain, "SUPABASE_SERVICE_ROLE_KEY"],
      resolvedPath: toSrcRelative(filePath, srcRoot),
      reason: "Client-reachable module references SUPABASE_SERVICE_ROLE_KEY.",
    };
  }

  for (const specifier of parsed.specifiers) {
    const resolved = resolveModuleSpecifier(specifier, filePath, srcRoot);
    if (!resolved) continue;

    if (resolved.kind === "server-only-package") {
      return {
        chain: [...chain, specifier],
        resolvedPath: "server-only",
        reason: "Client Component directly or transitively imports 'server-only'.",
      };
    }

    const srcRel = toSrcRelative(resolved.path, srcRoot);

    if (SERVER_ACTIONS_PATTERN.test(srcRel)) {
      // Server Actions are callable from Client Components as RPC stubs, so do not recurse
      // into their server-only domain/repository imports. However, flag if the action module
      // itself imports "server-only", which blocks client invocation in Next.js.
      const actionContent = readFileSync(resolved.path, "utf8");
      const actionParsed = cache.get(resolved.path) ?? inspectModule(resolved.path, actionContent);
      cache.set(resolved.path, actionParsed);
      if (actionParsed.specifiers.includes("server-only")) {
        return {
          chain: [...chain, specifier, "server-only"],
          resolvedPath: srcRel,
          reason:
            "Server Action module imported by a Client Component must not import 'server-only'.",
        };
      }
      continue;
    }

    if (isServerOnlyRelPath(srcRel)) {
      return {
        chain: [...chain, specifier],
        resolvedPath: srcRel,
        reason: "Client Component directly or transitively imports a server-only module.",
      };
    }

    const nested = findBoundaryViolation(
      resolved.path,
      srcRoot,
      cache,
      [...chain, specifier],
      new Set(visited)
    );
    if (nested) return nested;
  }

  return null;
}

/**
 * Checks all `'use client'` modules under `projectRoot/src` for direct or
 * transitive server-only boundary violations.
 *
 * @param {string} projectRoot
 * @returns {{ ok: boolean; checkedCount: number; violations: Array<{ file: string; importChain: string; resolvedPath: string; reason: string }> }}
 */
export function checkClientBoundaries(projectRoot) {
  const srcRoot = join(projectRoot, "src");
  const allFiles = collectSourceFiles(srcRoot);
  const cache = new Map();
  const violations = [];
  let checkedCount = 0;

  for (const file of allFiles) {
    const content = readFileSync(file, "utf8");
    const parsed = inspectModule(file, content);
    cache.set(file, parsed);

    if (!parsed.isClientComponent) continue;
    checkedCount += 1;

    const violation = findBoundaryViolation(file, srcRoot, cache);
    if (violation) {
      violations.push({
        file: relative(projectRoot, file).replace(/\\/g, "/"),
        importChain: violation.chain.join(" -> "),
        resolvedPath: violation.resolvedPath,
        reason: violation.reason,
      });
    }
  }

  return {
    ok: violations.length === 0,
    checkedCount,
    violations,
  };
}

function main() {
  const __filename = fileURLToPath(import.meta.url);
  const projectRoot = resolve(dirname(__filename), "..");
  const result = checkClientBoundaries(projectRoot);

  if (result.ok) {
    process.stdout.write(
      `PASS: 'use client' boundary check passed (${result.checkedCount} client module(s) checked, 0 violations).\n`
    );
    process.exit(0);
  }

  console.error("FAIL: 'use client' boundary check detected server-only import violation(s):");
  for (const v of result.violations) {
    console.error(`  File:     ${v.file}`);
    console.error(`  Chain:    ${v.importChain}`);
    console.error(`  Resolved: ${v.resolvedPath}`);
    console.error(`  Reason:   ${v.reason}\n`);
  }
  process.exit(1);
}

const isCliInvocation =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isCliInvocation) {
  main();
}
