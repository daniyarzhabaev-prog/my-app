// Куда вернуть человека после входа. Только внутренние адреса, чтобы не получить open redirect.

// Адрес запоминается в cookie, а не в ссылке возврата: ссылка остаётся той же,
// что разрешена в настройках Supabase.
export const NEXT_COOKIE = "next_path";

// Столько же живёт ссылка из письма.
export const NEXT_MAX_AGE = 60 * 60;

const BASE = "http://internal.invalid";

export function safePath(raw: string | null | undefined): string | null {
  if (!raw?.startsWith("/")) return null;
  // Разбираем так же, как браузер: «//сайт» и «/\\сайт» ведут на чужой сайт.
  const url = new URL(raw, BASE);
  if (url.origin !== BASE || url.pathname.startsWith("//")) return null;
  if (/^\/(login|auth|api)(\/|$)/.test(url.pathname)) return null;
  return url.pathname + url.search;
}
