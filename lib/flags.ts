// Фича-флаги: функция спрятана, пока переменная окружения не равна "1".
// На Vercel флаг включён только в Preview, в Production его нет, поэтому там функция выключена.
// По умолчанию (переменной нет) все функции выключены.
export const FLAGS = {
  // Полоса со счётчиками заявок по статусам над списком.
  statusSummary: "FEATURE_STATUS_SUMMARY",
  // Платежи туриста (этап 1). Требует миграции tourist_payments.
  payments: "FEATURE_PAYMENTS",
  // Оформление «Море»: голубые цвета, шапка и значки статусов.
  seaTheme: "FEATURE_SEA_THEME",
} as const;

export type FlagName = keyof typeof FLAGS;

export function isEnabled(flag: FlagName, env: Record<string, string | undefined> = process.env) {
  return env[FLAGS[flag]] === "1";
}
