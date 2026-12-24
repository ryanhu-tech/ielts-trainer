import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: 4,
  timeout: 30_000,
  use: { ...devices["Pixel 7"], baseURL: process.env.BASE_URL ?? "http://localhost:4173/" },
  webServer: process.env.BASE_URL ? undefined
    : { command: "npx vite preview --port 4173 --strictPort", url: "http://localhost:4173/" },
});
