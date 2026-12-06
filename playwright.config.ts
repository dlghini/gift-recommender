import { defineConfig, devices } from "@playwright/test";

// Browser tests for the gift finder. `npm run test:finder` builds the site and
// serves it on port 3100 (so it never collides with a `next dev` on 3000).
// Set BASE_URL to test a server that is already running instead, for example
// BASE_URL=http://localhost:3000 npm run test:finder:only
const PORT = 3100;
const baseURL = process.env.BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        url: `http://localhost:${PORT}/wizard`,
        reuseExistingServer: true,
        timeout: 60_000,
      },
});
