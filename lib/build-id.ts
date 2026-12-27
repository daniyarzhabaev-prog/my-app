// ID сборки для подвала страницы: по нему видно, какой деплой Vercel сейчас отвечает.
// Это не секрет: тот же ID виден в панели Vercel. Локально и вне Vercel показываем "local".
export function buildId(env: Record<string, string | undefined> = process.env): string {
  return env.VERCEL_DEPLOYMENT_ID || "local";
}
