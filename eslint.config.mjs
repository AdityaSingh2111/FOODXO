// eslint.config.mjs
// ESLint flat configuration for the Homemade Food Marketplace.
// Enforces strict TypeScript, import discipline, and architectural boundaries.
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";

import tsPlugin from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import boundariesPlugin from "eslint-plugin-boundaries";
import importXPlugin from "eslint-plugin-import-x";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const ALL_DOMAINS = [
  "domain-operations",
  "domain-localities",
  "domain-location",
  "domain-identity",
  "domain-kitchens",
  "domain-catalog",
  "domain-orders",
  "domain-payments",
  "domain-settlements",
  "domain-subscriptions",
  "domain-engagement",
  "domain-notifications",
];

const SERVER_ONLY_LAYERS = [
  "server-auth",
  "server-cache",
  "server-security",
  "server-data",
  "server-adapters",
  "server-orchestrators",
  "server-integrations",
  ...ALL_DOMAINS,
];

/** @type {import("eslint").Linter.Config[]} */
const config = [
  // Global ignores — generated and dependency directories.
  {
    ignores: [
      ".next/**",
      "out/**",
      "dist/**",
      "build/**",
      "coverage/**",
      "node_modules/**",
      "next-env.d.ts",
    ],
  },

  // Native Next.js flat configs (Core Web Vitals + TypeScript).
  ...nextCoreWebVitals,
  ...nextTypescript,

  // Strict TypeScript, import cycle detection, and architectural boundaries.
  {
    files: ["**/*.ts", "**/*.tsx"],
    plugins: {
      "@typescript-eslint": tsPlugin,
      "import-x": importXPlugin,
      boundaries: boundariesPlugin,
    },
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: resolve(__dirname, "tsconfig.json"),
        tsconfigRootDir: __dirname,
      },
    },
    settings: {
      "import-x/resolver": {
        typescript: {
          project: resolve(__dirname, "tsconfig.json"),
        },
      },
      // eslint-plugin-boundaries architectural element definitions.
      "boundaries/elements": [
        { type: "ui", pattern: "src/components/ui/**" },
        { type: "patterns", pattern: "src/components/patterns/**" },
        { type: "shells", pattern: "src/components/shells/**" },
        { type: "lib-domain", pattern: "src/lib/domain/**" },
        { type: "lib-other", pattern: "src/lib/**" },
        { type: "config", pattern: "src/config/**" },
        { type: "features", pattern: "src/features/**" },
        { type: "app", pattern: "src/app/**" },
        { type: "server-auth", pattern: "src/server/auth/**" },
        { type: "server-cache", pattern: "src/server/cache/**" },
        { type: "server-security", pattern: "src/server/security/**" },
        { type: "server-data", pattern: "src/server/data/**" },
        { type: "domain-operations", pattern: "src/server/domains/operations/**" },
        { type: "domain-localities", pattern: "src/server/domains/localities/**" },
        { type: "domain-location", pattern: "src/server/domains/location/**" },
        { type: "domain-identity", pattern: "src/server/domains/identity/**" },
        { type: "domain-kitchens", pattern: "src/server/domains/kitchens/**" },
        { type: "domain-catalog", pattern: "src/server/domains/catalog/**" },
        { type: "domain-orders", pattern: "src/server/domains/orders/**" },
        { type: "domain-payments", pattern: "src/server/domains/payments/**" },
        { type: "domain-settlements", pattern: "src/server/domains/settlements/**" },
        { type: "domain-subscriptions", pattern: "src/server/domains/subscriptions/**" },
        { type: "domain-engagement", pattern: "src/server/domains/engagement/**" },
        { type: "domain-notifications", pattern: "src/server/domains/notifications/**" },
        { type: "server-adapters", pattern: "src/server/adapters/**" },
        { type: "server-orchestrators", pattern: "src/server/orchestrators/**" },
        { type: "server-integrations", pattern: "src/server/integrations/**" },
        { type: "server-actions", pattern: "src/server/actions/**" },
      ],
      "boundaries/files": [{ pattern: "src/config/env.server.ts", category: "server-env" }],
      "boundaries/ignore": [".next/**", "node_modules/**", "tests/**", "scripts/**"],
    },
    rules: {
      // --- TypeScript strict rules ---
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unsafe-assignment": "error",
      "@typescript-eslint/no-unsafe-member-access": "error",
      "@typescript-eslint/no-unsafe-call": "error",
      "@typescript-eslint/no-unsafe-return": "error",
      "@typescript-eslint/no-unsafe-argument": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { prefer: "type-imports" }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],

      // Ban @ts-ignore and @ts-nocheck completely.
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-ignore": true,
          "ts-nocheck": true,
          "ts-expect-error": "allow-with-description",
          minimumDescriptionLength: 10,
        },
      ],

      // --- Console discipline: ban all console in application source ---
      "no-console": "error",

      // --- Import discipline ---
      "import-x/no-cycle": "error",
      "import-x/no-duplicates": "error",
      "import-x/order": [
        "error",
        {
          groups: ["builtin", "external", "internal", "parent", "sibling", "index", "type"],
          "newlines-between": "always",
          alphabetize: { order: "asc" },
        },
      ],

      // --- Architectural boundary policies (eslint-plugin-boundaries v7 syntax) ---
      "boundaries/dependencies": [
        "error",
        {
          default: "allow",
          policies: [
            // src/components/ui/** cannot import server, features, app, patterns, or shells.
            {
              from: { element: { type: "ui" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      ...SERVER_ONLY_LAYERS,
                      "server-actions",
                      "features",
                      "app",
                      "patterns",
                      "shells",
                    ],
                  },
                },
              },
              message:
                "Shared UI primitives (src/components/ui) must not import server, feature, or app modules.",
            },
            // Patterns and shells cannot import server-only modules, features, or app.
            {
              from: { element: { types: ["patterns", "shells"] } },
              disallow: {
                to: {
                  element: {
                    types: [...SERVER_ONLY_LAYERS, "features", "app"],
                  },
                },
              },
              message:
                "Shared component patterns/shells must not import server-only, feature, or app modules.",
            },
            // src/lib/** (domain and utilities) must not depend on server, features, or app modules.
            {
              from: { element: { types: ["lib-domain", "lib-other"] } },
              disallow: {
                to: {
                  element: {
                    types: [...SERVER_ONLY_LAYERS, "server-actions", "features", "app"],
                  },
                },
              },
              message: "Shared client-safe src/lib modules must not depend on server modules.",
            },
            // Client layers and shared libs cannot import server-only env secrets.
            {
              from: {
                element: {
                  types: ["ui", "patterns", "shells", "lib-domain", "lib-other", "features"],
                },
              },
              disallow: { to: { file: { categories: "server-env" } } },
              message:
                "Client modules and shared libraries must not import server-only environment configuration.",
            },
            // src/server/cache/** must remain strictly bottom-tier with zero domain/feature/app imports.
            {
              from: { element: { type: "server-cache" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      ...ALL_DOMAINS,
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message:
                "src/server/cache modules must not depend on domains, orchestrators, actions, features, or app routes.",
            },
            // Features cannot import server-cache directly (routes/domains consume cached readers).
            {
              from: { element: { type: "features" } },
              disallow: { to: { element: { type: "server-cache" } } },
              message:
                "Features must not directly import src/server/cache/** (pass cached data via app Server Components).",
            },
            // src/app/** and src/features/** cannot directly import src/server/data/**.
            {
              from: { element: { types: ["features", "app"] } },
              disallow: { to: { element: { type: "server-data" } } },
              message:
                "App routes and features must not directly import src/server/data/** repositories or service-role clients.",
            },
            // Domain downward dependency chain:
            // settlements -> payments -> orders -> catalog -> kitchens -> identity -> localities -> operations
            // engagement -> operations
            {
              from: { element: { type: "domain-operations" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-localities",
                      "domain-identity",
                      "domain-kitchens",
                      "domain-catalog",
                      "domain-orders",
                      "domain-payments",
                      "domain-settlements",
                      "domain-engagement",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message: "operations domain cannot depend on any higher-level or peer domain.",
            },
            {
              from: { element: { type: "domain-localities" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-identity",
                      "domain-kitchens",
                      "domain-catalog",
                      "domain-orders",
                      "domain-payments",
                      "domain-settlements",
                      "domain-engagement",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message: "localities domain may only depend on operations.",
            },
            {
              from: { element: { type: "domain-identity" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-kitchens",
                      "domain-catalog",
                      "domain-orders",
                      "domain-payments",
                      "domain-settlements",
                      "domain-engagement",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message: "identity domain may only depend on localities and operations.",
            },
            {
              from: { element: { type: "domain-kitchens" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-catalog",
                      "domain-orders",
                      "domain-payments",
                      "domain-settlements",
                      "domain-engagement",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message: "kitchens domain may only depend on identity, localities, and operations.",
            },
            {
              from: { element: { type: "domain-catalog" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-orders",
                      "domain-payments",
                      "domain-settlements",
                      "domain-engagement",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message:
                "catalog domain may only depend on kitchens, identity, localities, and operations.",
            },
            {
              from: { element: { type: "domain-orders" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-payments",
                      "domain-settlements",
                      "domain-engagement",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message:
                "orders domain may only depend on catalog, kitchens, identity, localities, and operations.",
            },
            {
              from: { element: { type: "domain-payments" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-settlements",
                      "domain-engagement",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message:
                "payments domain may only depend on orders, catalog, kitchens, identity, localities, and operations.",
            },
            {
              from: { element: { type: "domain-settlements" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-engagement",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message:
                "settlements domain may only depend on payments, orders, catalog, kitchens, identity, localities, and operations.",
            },
            {
              from: { element: { type: "domain-engagement" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-localities",
                      "domain-identity",
                      "domain-kitchens",
                      "domain-catalog",
                      "domain-orders",
                      "domain-payments",
                      "domain-settlements",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message: "engagement domain may only depend on operations.",
            },
            {
              from: { element: { type: "domain-location" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-identity",
                      "domain-kitchens",
                      "domain-catalog",
                      "domain-orders",
                      "domain-payments",
                      "domain-settlements",
                      "domain-subscriptions",
                      "domain-engagement",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message: "location domain may only depend on localities and operations.",
            },
            {
              from: { element: { type: "domain-subscriptions" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-catalog",
                      "domain-orders",
                      "domain-payments",
                      "domain-settlements",
                      "domain-engagement",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message:
                "subscriptions domain may only depend on kitchens, identity, localities, and operations.",
            },
            {
              from: { element: { type: "domain-notifications" } },
              disallow: {
                to: {
                  element: {
                    types: [
                      "domain-operations",
                      "domain-localities",
                      "domain-location",
                      "domain-identity",
                      "domain-kitchens",
                      "domain-catalog",
                      "domain-orders",
                      "domain-payments",
                      "domain-settlements",
                      "domain-subscriptions",
                      "domain-engagement",
                      "server-orchestrators",
                      "server-actions",
                      "features",
                      "app",
                    ],
                  },
                },
              },
              message:
                "notifications domain is bottom-tier and may only depend on server-data, server-adapters, server-auth, config, and lib.",
            },
          ],
        },
      ],
    },
  },

  // src/lib/domain/** must remain pure TypeScript — ban React, Next.js, Supabase, and server-only.
  {
    files: ["src/lib/domain/**/*.ts", "src/lib/domain/**/*.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react",
                "react/*",
                "react-dom",
                "react-dom/*",
                "next",
                "next/*",
                "@supabase/*",
                "server-only",
                "@/server/*",
              ],
              message:
                "src/lib/domain/** must remain pure TypeScript with zero React, Next.js, Supabase, or server imports.",
            },
          ],
        },
      ],
    },
  },

  // All client-safe src/lib/** must never import server-only package.
  {
    files: ["src/lib/**/*.ts", "src/lib/**/*.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message: "src/lib/** must remain client-safe and never import 'server-only'.",
            },
          ],
        },
      ],
    },
  },

  // Operational scripts (scripts/**, ops/**) — permit controlled console.warn and console.error only.
  {
    files: ["scripts/**/*.mjs", "scripts/**/*.ts", "ops/**/*.mjs", "ops/**/*.ts"],
    rules: {
      "no-console": ["error", { allow: ["warn", "error"] }],
    },
  },
];

export default config;
