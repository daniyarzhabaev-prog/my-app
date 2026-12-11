// Один раз: открывает Chrome с отдельным профилем, человек входит сам (Google или письмо).
// Пароли и коды сюда не попадают: скрипт только ждёт, пока адрес сменится со страницы входа.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), ".profile");
const base = process.env.E2E_BASE_URL ?? "https://my-app-five-tau-10.vercel.app";

const context = await chromium.launchPersistentContext(profile, {
  channel: "chrome",
  headless: false,
  ignoreDefaultArgs: ["--enable-automation"],
  args: ["--disable-blink-features=AutomationControlled"],
});
const page = context.pages()[0] ?? (await context.newPage());
await page.goto(`${base}/login`);
console.log("Войдите в открывшемся окне как менеджер (zhabayev.touragent@gmail.com). Жду до 5 минут...");
await page.waitForURL((url) => url.origin === new URL(base).origin && !url.pathname.startsWith("/login"), {
  timeout: 5 * 60_000,
});
console.log(`Вход выполнен, открыта страница ${new URL(page.url()).pathname}. Окно закрываю.`);
await context.close();
