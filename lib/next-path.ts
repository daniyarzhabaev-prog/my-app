// Куда вернуть человека после входа. Только внутренние адреса, чтобы не получить open redirect.

// Адрес запоминается в cookie, а не в ссылке возврата: ссылка остаётся той же,
// что разрешена в настройках Supabase.
export const NEXT_COOKIE = "next_path";

// Дольше, чем живёт ссылка из письма: кто открыл просроченную и запросил новую,
// тоже должен попасть по адресу.
export const NEXT_MAX_AGE = 24 * 60 * 60;

const BASE = "http://internal.invalid";

export function safePath(raw: string | null | undefined): string | null {
  if (!raw?.startsWith("/")) return null;
  // Разбираем так же, как браузер: «//сайт» и «/\\сайт» ведут на чужой сайт.
  // «//[» и подобные не разбираются вовсе: это тоже отказ, а не падение.
  if (!URL.canParse(raw, BASE)) return null;
  const url = new URL(raw, BASE);
  if (url.origin !== BASE || url.pathname.startsWith("//")) return null;
  if (/^\/(login|auth|api)(\/|$)/.test(url.pathname)) return null;
  return url.pathname + url.search;
}
