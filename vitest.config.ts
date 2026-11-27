// vitest.config.ts
// Vitest configuration for unit and component tests.
// Uses Vite's native resolve.tsconfigPaths for @/* alias resolution matching tsconfig.json.
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    globals: true,
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/unit/**/*.test.tsx"],
    exclude: ["tests/integration/**", "tests/e2e/**", "node_modules/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      exclude: ["node_modules/**", ".next/**", "tests/**", "**/*.config.*", "**/*.d.ts"],
    },
  },
});
