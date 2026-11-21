import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  css: { postcss: {} }, // tests don't render CSS; skip the Tailwind PostCSS plugin
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: { include: ["lib/**/*.test.ts"] },
});
