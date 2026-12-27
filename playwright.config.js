import { defineConfig, devices } from "@playwright/test";

// ENGINE=webkit runs the same tests as an iPhone
const webkit = process.env.ENGINE === "webkit";
const phone = devices[webkit ? "iPhone 15" : "Pixel 7"];
// A pretend microphone that beeps, so recording can be tested without hardware
const args = webkit ? [] : ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: 4,
  timeout: 60_000, // every play includes the 1.5 s lead
  use: { ...phone, launchOptions: { args, executablePath: process.env.BROWSER_PATH }, baseURL: process.env.BASE_URL ?? "http://localhost:4173/" },
  webServer: process.env.BASE_URL ? undefined
    : { command: "npx vite preview --port 4173 --strictPort", url: "http://localhost:4173/", reuseExistingServer: true },
});
