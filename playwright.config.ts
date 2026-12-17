import { defineConfig, devices } from "@playwright/test";

const databaseUrl =
  process.env.TEST_DATABASE_URL ?? "postgres://bolisu:change-me@127.0.0.1:55432/bolisu";
const baseURL = "http://localhost:5173";
const API_PORT = "3100";
const GEMINI_PORT = "3101";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "retain-on-failure", screenshot: "only-on-failure", locale: "ru-RU" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: [
    {
      command: "node e2e/fake-gemini.ts",
      url: `http://127.0.0.1:${GEMINI_PORT}`,
      env: { PORT: GEMINI_PORT },
    },
    {
      command: "node apps/api/src/migrate.ts && node apps/api/src/server.ts",
      url: `http://127.0.0.1:${API_PORT}/readyz`,
      env: {
        DATABASE_URL: databaseUrl,
        PUBLIC_URL: baseURL,
        PORT: API_PORT,
        LOG_LEVEL: "warn",
        RATE_LIMIT_PER_MINUTE: "100000",
        GEMINI_API_KEY: "fake",
        GEMINI_URL: `http://127.0.0.1:${GEMINI_PORT}`,
      },
    },
    {
      command: "npm run build -w @bolisu/web && npm run preview -w @bolisu/web",
      url: baseURL,
      env: { API_URL: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
