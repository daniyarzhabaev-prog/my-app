#!/usr/bin/env node
// Нагрузочный тест: N одновременных «пользователей» проходят основной путь менеджера.
// ТОЛЬКО против адреса превью, не рабочего сайта (скрипт отказывается).
//
//   LOADTEST_BASE=https://my-app-git-<ветка>-<аккаунт>.vercel.app npm run load
//
// Секреты читаются из .env.loadtest (LOADTEST_BYPASS=секрет защиты превью Vercel) и
// .env.loadtest.cookies (вход менеджера, npm run load:cookies). Оба файла в .gitignore, в вывод не попадают.
// Честное ограничение: все «пользователи» входят одним аккаунтом.
import { readFileSync, existsSync, writeFileSync } from "node:fs";

const PRODUCTION = "my-app-five-tau-10.vercel.app";
const base = (process.env.LOADTEST_BASE ?? "").replace(/\/$/, "");
if (!base.startsWith("https://") || new URL(base).host === PRODUCTION || !base.includes("vercel.app")) {
  console.error("Нужен LOADTEST_BASE: адрес ПРЕВЬЮ на vercel.app, не рабочий сайт.");
  process.exit(2);
}

const readEnv = (file) =>
  existsSync(file)
    ? Object.fromEntries(
        readFileSync(file, "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()])
      )
    : {};
const app = readEnv(".env.local");
const SUPABASE_URL = app.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = app.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const BYPASS = readEnv(".env.loadtest").LOADTEST_BYPASS;
let cookieHeader = existsSync(".env.loadtest.cookies") ? readFileSync(".env.loadtest.cookies", "utf8").trim() : "";
if (!SUPABASE_URL || !ANON_KEY || !BYPASS || !cookieHeader) {
  console.error("Не хватает данных: .env.local, .env.loadtest (LOADTEST_BYPASS) или .env.loadtest.cookies.");
  process.exit(2);
}

const STAGES = (process.env.LOADTEST_STAGES ?? "10,25,50").split(",").map(Number);
const ITERATIONS = Number(process.env.LOADTEST_ITERATIONS ?? 3);
const REQUEST_NUMBER = process.env.LOADTEST_REQUEST ?? "3";

const headers = () => ({ "x-vercel-protection-bypass": BYPASS, cookie: cookieHeader });

// Разбираем access_token из cookie Supabase (может быть разбит на куски .0, .1).
function accessToken() {
  const parts = cookieHeader.split("; ").map((c) => [c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1)]);
  const chunks = parts.filter(([n]) => /^sb-.+-auth-token(\.\d+)?$/.test(n)).sort(([a], [b]) => a.localeCompare(b));
  const joined = chunks.map(([, v]) => v).join("").replace(/^base64-/, "");
  return JSON.parse(Buffer.from(joined, "base64url").toString("utf8")).access_token;
}

// Один обмен в начале: сервер может обновить сессию, новые cookie берём для всех (как сделал бы браузер).
async function warmUp() {
  const res = await fetch(`${base}/requests`, { headers: headers(), redirect: "manual" });
  const set = res.headers.getSetCookie?.() ?? [];
  const fresh = new Map(cookieHeader.split("; ").map((c) => [c.slice(0, c.indexOf("=")), c]));
  for (const line of set) {
    const pair = line.split(";")[0];
    if (pair.startsWith("sb-")) fresh.set(pair.slice(0, pair.indexOf("=")), pair);
  }
  cookieHeader = [...fresh.values()].join("; ");
  return res.status;
}

const stat = (arr, p) => (arr.length ? [...arr].sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor(arr.length * p))] : 0);

async function timed(name, fn) {
  const started = performance.now();
  try {
    const { status, ok } = await fn();
    return { name, ms: performance.now() - started, status, ok };
  } catch (e) {
    return { name, ms: performance.now() - started, status: e?.name === "TimeoutError" ? "timeout" : "network", ok: false };
  }
}
const signal = () => AbortSignal.timeout(30_000);

async function page(path, mustContain) {
  const res = await fetch(`${base}${path}`, { headers: headers(), redirect: "manual", signal: signal() });
  const text = res.status === 200 ? await res.text() : "";
  // React вставляет в HTML разделитель «<!-- -->» между кусками текста: сравниваем без него.
  const clean = text.replaceAll("<!-- -->", "");
  return { status: res.status, ok: res.status === 200 && clean.includes(mustContain) };
}

async function main() {
  const warm = await warmUp();
  if (warm !== 200) {
    console.error(`Разогрев не удался: статус ${warm} (вход просрочен или неверен секрет превью). Остановлено.`);
    process.exit(3);
  }
  const token = accessToken();
  const rest = (path, init = {}) =>
    fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: ANON_KEY, authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) },
      signal: signal(),
    });
  const idRes = await rest(`inquiries?number=eq.${REQUEST_NUMBER}&select=id`);
  const inquiryId = (await idRes.json())[0]?.id;
  if (!inquiryId) {
    console.error(`Заявка № ${REQUEST_NUMBER} не найдена для этого менеджера. Остановлено.`);
    process.exit(3);
  }
  const options = ["visit", "call_back", "considering"];

  const results = [];
  for (const users of STAGES) {
    const samples = [];
    const started = performance.now();
    await Promise.all(
      Array.from({ length: users }, async (_, u) => {
        for (let i = 0; i < ITERATIONS; i++) {
          samples.push(await timed("список", () => page("/requests", "Мои заявки")));
          samples.push(await timed("заявка", () => page(`/requests/${REQUEST_NUMBER}`, `Заявка № ${REQUEST_NUMBER}`)));
          samples.push(
            await timed("сохранение", async () => {
              const res = await rest("rpc/save_substatus", {
                method: "POST",
                body: JSON.stringify({ p_id: inquiryId, p_substatus: options[(u + i) % 3], p_next: "2027-03-01T10:00:00+05:00", p_desired: null }),
              });
              return { status: res.status, ok: res.ok };
            })
          );
          samples.push(await timed("health", () => page("/api/health", '"status":"ok"')));
          await new Promise((r) => setTimeout(r, 100 + Math.random() * 300));
        }
      })
    );
    const seconds = (performance.now() - started) / 1000;
    const bad = samples.filter((s) => !s.ok);
    const codes = {};
    for (const s of samples) codes[s.status] = (codes[s.status] ?? 0) + 1;
    const ms = samples.map((s) => s.ms);
    results.push({
      users,
      requests: samples.length,
      seconds: Number(seconds.toFixed(1)),
      rps: Number((samples.length / seconds).toFixed(1)),
      errors: bad.length,
      errorPercent: Number(((bad.length / samples.length) * 100).toFixed(1)),
      statuses: codes,
      p50: Math.round(stat(ms, 0.5)),
      p95: Math.round(stat(ms, 0.95)),
      max: Math.round(Math.max(...ms)),
    });
    console.log(
      `${String(users).padStart(3)} польз.: запросов ${samples.length}, ошибок ${bad.length} (${results.at(-1).errorPercent}%), p50 ${results.at(-1).p50} мс, p95 ${results.at(-1).p95} мс, макс ${results.at(-1).max} мс, коды ${JSON.stringify(codes)}`
    );
    // Защита общей базы: при 20 % ошибок дальше не поднимаемся.
    if (results.at(-1).errorPercent >= 20) {
      console.log("Ошибок 20 % и больше: останавливаюсь, предел найден.");
      break;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  const out = { base: new URL(base).host, at: new Date().toISOString(), iterations: ITERATIONS, results };
  const outFile = process.env.LOADTEST_OUT ?? "docs/load-test-result.json";
  writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");
  console.log(`Результат записан в ${outFile}`);
}

await main();
