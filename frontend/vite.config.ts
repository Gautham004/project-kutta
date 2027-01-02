import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative paths let a local server, such as the one built into pywebview, serve dist/ from any folder.
  base: "./",
  plugins: [react()],
  // The shared schemas live one level up.
  server: { port: 5180, strictPort: true, fs: { allow: [".."] } },
  build: { chunkSizeWarningLimit: 800 },
  test: { include: ["tests/**/*.test.ts"] },
});
