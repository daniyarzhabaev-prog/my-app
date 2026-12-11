// Проверка «жив ли сервис»: сайт отвечает и база достижима. Без обращений к данным людей.

export type Health = {
  status: "ok" | "degraded";
  app: "ok";
  db: "ok" | "down" | "not_configured";
  version: string;
  checkedAt: string;
};

type Deps = {
  supabaseUrl?: string;
  anonKey?: string;
  version?: string;
  fetchFn?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
};

// У Supabase есть открытый адрес состояния сервиса авторизации: 200, если база и сервис живы.
async function pingDatabase(url: string, key: string, fetchFn: typeof fetch, timeoutMs: number) {
  try {
    const res = await fetchFn(`${url}/auth/v1/health`, {
      headers: { apikey: key },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    return res.ok ? "ok" : "down";
  } catch {
    return "down";
  }
}

export async function checkHealth(deps: Deps = {}): Promise<{ body: Health; httpStatus: number }> {
  const {
    supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
    anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    version = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
    fetchFn = fetch,
    now = () => new Date(),
    timeoutMs = 3000,
  } = deps;

  const db = supabaseUrl && anonKey ? await pingDatabase(supabaseUrl, anonKey, fetchFn, timeoutMs) : "not_configured";
  const ok = db === "ok";
  return {
    // Сообщаем только состояние: ни адресов, ни ключей, ни текста ошибок.
    body: { status: ok ? "ok" : "degraded", app: "ok", db, version, checkedAt: now().toISOString() },
    httpStatus: ok ? 200 : 503,
  };
}
