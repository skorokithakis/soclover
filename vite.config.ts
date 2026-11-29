import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [svelte()],
  test: {
    // Tests arrive with the features; until then an empty run must stay green.
    passWithNoTests: true,
  },
});
