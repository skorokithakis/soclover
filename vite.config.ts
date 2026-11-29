import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

export default defineConfig({
  // The same build is served at the root of soclover.stavros.io and at games.stavros.io/soclover/. A relative base works at both without a per-host build flag.
  base: "./",
  plugins: [svelte()],
});
