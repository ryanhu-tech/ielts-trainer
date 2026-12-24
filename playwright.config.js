import { defineConfig, devices } from "@playwright/test";

// ENGINE=webkit runs the same tests as an iPhone
const phone = devices[process.env.ENGINE === "webkit" ? "iPhone 15" : "Pixel 7"];

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: 4,
  timeout: 30_000,
  use: { ...phone, launchOptions: { executablePath: process.env.BROWSER_PATH }, baseURL: process.env.BASE_URL ?? "http://localhost:4173/" },
  webServer: process.env.BASE_URL ? undefined
    : { command: "npx vite preview --port 4173 --strictPort", url: "http://localhost:4173/" },
});
