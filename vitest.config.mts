import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (p: string) => fileURLToPath(new URL(`./src/${p}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "server-only": src("test/server-only-stub.ts"),
      "@": src(""),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.mjs"],
    environment: "node",
    // Modules that import the database load with a dummy URL; no test queries it.
    env: { DATABASE_URL: "postgresql://test:test@localhost/test", JWT_SECRET: "test-secret-test-secret-test-secret-1234" },
  },
});
