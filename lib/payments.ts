// Платежи туриста: расчеты и тексты. Без обращений к базе, чтобы проверять тестами.
// Те же правила проверяют функции базы (миграция tourist_payments).

export type PaymentStatus = "pending" | "confirmed" | "rejected" | "cancelled";

export type Payment = {
  id: string;
  payer_name: string;
  payer_iin: string;
  paid_on: string;
  amount_kzt: number;
  rate: number;
  amount_cur: number;
  method_id: string;
  status: PaymentStatus;
  reason: string | null;
  receipt_at: string | null;
  // Только руководителю: менеджеру база эти строки не отдает.
  payment_fees: { fee_kzt: number; pct: number } | null;
};

export type ScheduleRow = { due_date: string; amount: number };

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "Ждет подтверждения",
  confirmed: "Подтвержден",
  rejected: "Отклонен",
  cancelled: "Отменен",
};

export const CURRENCIES = ["USD", "EUR", "KZT"];

const round = (n: number) => Math.round(n * 100) / 100;

export function money(n: number) {
  return n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
}

// Отметки времени приходят в UTC, поэтому переводим их в день по Алматы.
export function ruDate(iso: string) {
  const day = iso.length > 10 ? almatyToday(Date.parse(iso)) : iso;
  return day.split("-").reverse().join(".");
}

export function almatyToday(now = Date.now()) {
  return new Date(now + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// «1 000», «517,5». null, если это не число больше нуля.
// У сумм и цен 2 знака после запятой, чтобы «100.000» не стало сотней; у курса до 4.
export function parseNumberInput(raw: string, decimals = 2): number | null {
  const s = raw.replace(/\s/g, "").replace(",", ".");
  const format = new RegExp(`^\\d{1,10}(\\.\\d{1,${decimals}})?$`);
  return format.test(s) && Number(s) > 0 ? Number(s) : null;
}

// Платеж, который еще считается: не отклонен и не отменен.
export const isLive = (p: { status: string }) => p.status === "pending" || p.status === "confirmed";

export const missingReceipts = (list: { status: string; receipt_at: string | null }[]) =>
  list.filter((p) => isLive(p) && !p.receipt_at).length;

export function inCurrency(currency: string, kzt: number, rate: number | null) {
  const used = currency === "KZT" ? 1 : rate;
  return used ? round(kzt / used) : null;
}

type Money = { status: string; amount_cur: number; amount_kzt: number };

export function summary(price: number, payments: Money[]) {
  const confirmed = payments.filter((p) => p.status === "confirmed");
  const paid = round(confirmed.reduce((s, p) => s + Number(p.amount_cur), 0));
  const paidKzt = round(confirmed.reduce((s, p) => s + Number(p.amount_kzt), 0));
  return { paid, paidKzt, rest: round(price - paid) };
}

export function paymentState(paidFull: string | null, paid: number) {
  if (paidFull === "done") return "Оплачено полностью";
  if (paidFull === "requested") return "Полная оплата ждет подтверждения";
  return paid > 0 ? "Оплачено частично" : "Не оплачено";
}

// Сколько должны были заплатить по графику к сегодняшнему дню и не заплатили.
export function overdue(
  schedule: ScheduleRow[],
  price: number,
  paid: number,
  today: string,
  paidFull: string | null = null
) {
  // Остаток, закрытый руководителем, не должен вечно висеть просрочкой.
  if (paidFull === "done") return 0;
  const due = schedule
    .filter((r) => r.due_date < today)
    .reduce((s, r) => s + Number(r.amount), 0);
  return Math.max(0, round(Math.min(due, price) - paid));
}

// Дней до вылета (отрицательное: уже улетели).
export function daysUntil(date: string, today: string) {
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}

export type PaymentForm = {
  name: string;
  iin: string;
  date: string;
  kzt: string;
  rate: string;
  method: string;
};

export function missingPayment(f: PaymentForm, currency: string, today: string) {
  return {
    name: !f.name.trim(),
    iin: !/^\d{12}$/.test(f.iin),
    date: !f.date || f.date > today,
    kzt: parseNumberInput(f.kzt) === null,
    rate: currency !== "KZT" && parseNumberInput(f.rate, 4) === null,
    method: !f.method,
  };
}

export function paymentArgs(f: PaymentForm, currency: string) {
  return {
    p_name: f.name.trim(),
    p_iin: f.iin,
    p_date: f.date,
    p_kzt: parseNumberInput(f.kzt),
    p_rate: currency === "KZT" ? 1 : parseNumberInput(f.rate, 4),
    p_method: f.method,
    p_currency: currency,
  };
}

export type Period = "all" | "today" | "week" | "month" | "last" | "custom";

export const PERIOD_LABELS: Record<Period, string> = {
  all: "Все время",
  today: "Сегодня",
  week: "Эта неделя",
  month: "Этот месяц",
  last: "Прошлый месяц",
  custom: "Даты «с» и «по»",
};

// Границы периода по дате оплаты, обе включительно. error: «с» позже «по».
export function periodRange(period: Period, today: string, from = "", to = "") {
  const d = new Date(`${today}T00:00:00Z`);
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  const day = (y: number, m: number, n: number) => iso(new Date(Date.UTC(y, m, n)));
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  let range = { from: "", to: "" };
  // Выбраны даты, а период оставлен «Все время»: значит нужны эти даты.
  if (period === "all" && (from || to)) range = { from, to };
  if (period === "today") range = { from: today, to: today };
  if (period === "week") {
    const monday = d.getUTCDate() - ((d.getUTCDay() + 6) % 7);
    range = { from: day(y, m, monday), to: day(y, m, monday + 6) };
  }
  if (period === "month") range = { from: day(y, m, 1), to: day(y, m + 1, 0) };
  if (period === "last") range = { from: day(y, m - 1, 1), to: day(y, m, 0) };
  if (period === "custom") range = { from, to };
  return { ...range, error: Boolean(range.from && range.to && range.from > range.to) };
}

export function feeTotals(rows: { status: string; method: string; fee: number }[]) {
  const sum = (list: { fee: number }[]) => round(list.reduce((s, r) => s + Number(r.fee), 0));
  const confirmed = rows.filter((r) => r.status === "confirmed");
  const methods = [...new Set(confirmed.map((r) => r.method))];
  return {
    total: sum(confirmed),
    pending: sum(rows.filter((r) => r.status === "pending")),
    byMethod: methods.map((m) => ({ method: m, fee: sum(confirmed.filter((r) => r.method === m)) })),
  };
}
