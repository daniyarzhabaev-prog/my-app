import { defineConfig } from "@playwright/test";

// Сквозные тесты ходят на настоящий адрес (по умолчанию рабочий сайт), а не в память.
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? "https://my-app-five-tau-10.vercel.app" },
});
