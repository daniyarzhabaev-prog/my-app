import path from "node:path";
import { test as base, chromium, type BrowserContext } from "@playwright/test";

// Отдельный профиль Chrome: в нём живёт вход менеджера, сделанный человеком один раз (npm run e2e:login).
// Папка в .gitignore: сессия это почти пароль, в Git и в чат она не попадает.
export const PROFILE = path.join(__dirname, ".profile");

export const test = base.extend<{ context: BrowserContext }>({
  context: async ({ baseURL }, provide) => {
    const context = await chromium.launchPersistentContext(PROFILE, {
      channel: "chrome", // уже установленный Chrome, браузер не скачивается
      headless: process.env.E2E_HEADED !== "1",
      baseURL,
      ignoreDefaultArgs: ["--enable-automation"],
      args: ["--disable-blink-features=AutomationControlled"],
    });
    await provide(context);
    await context.close();
  },
});

export { expect } from "@playwright/test";
