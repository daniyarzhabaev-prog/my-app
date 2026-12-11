// Забирает вход менеджера (cookie Supabase) из профиля Chrome, где человек уже вошёл (npm run e2e:login),
// и кладёт в .env.loadtest.cookies для нагрузочного теста. Файл в .gitignore (.env*), права только у владельца.
// Значения cookie нигде не печатаются.
import { chmodSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const here = path.dirname(fileURLToPath(import.meta.url));
const base = process.env.E2E_BASE_URL ?? "https://my-app-five-tau-10.vercel.app";

const context = await chromium.launchPersistentContext(path.join(here, ".profile"), {
  channel: "chrome",
  headless: true,
});
const cookies = (await context.cookies(base)).filter((c) => c.name.startsWith("sb-"));
await context.close();

if (cookies.length === 0) {
  console.error("Входа нет: выполните npm run e2e:login и повторите.");
  process.exit(1);
}
const file = path.join(here, "..", ".env.loadtest.cookies");
writeFileSync(file, cookies.map((c) => `${c.name}=${c.value}`).join("; ") + "\n");
chmodSync(file, 0o600);
console.log(`Сохранено cookie входа: ${cookies.length} шт. (значения не показываю).`);
