// Страница заявки: что на ней показывать. Без обращений к базе, чтобы проверять тестами.
import { toRow, type RequestRecord, type Role } from "@/lib/requests";

export type CardRecord = Omit<RequestRecord, "inquiry_contacts"> & {
  id: string;
  desired_dates: string | null;
  attempt_round: number;
  // Попытки всех кругов; считаются только попытки текущего.
  contact_attempts: { round: number }[];
  // Пусто, пока менеджер не взял заявку: так решает RLS в базе.
  inquiry_contacts: { contact: string; request_text: string } | null;
};

// Номер из адреса /requests/{номер}. Всё остальное означает «Заявка не найдена».
export function parseNumber(raw: string): number | null {
  return /^[1-9]\d{0,14}$/.test(raw) ? Number(raw) : null;
}

export function toCard(
  q: CardRecord,
  user: { id: string; role: Role },
  managers: Map<string, string>
) {
  const row = toRow(q, user.role, managers);
  const hidden = user.role === "user" && q.status === "new";
  return {
    id: q.id,
    title: `${row.name} · ${row.status}`,
    phone: hidden ? "Телефон скрыт" : q.inquiry_contacts?.contact || "Телефон не указан",
    query: hidden ? "запрос скрыт" : row.query,
    manager: q.owner_id ? row.manager : "не назначен",
    next: row.next,
    isNew: q.status === "new",
    canTake: user.role === "user" && q.status === "new" && q.owner_id === user.id,
    canAssign: user.role === "admin" && (q.status === "new" || q.status === "work"),
    canWork: q.status === "work" && (user.role === "admin" || q.owner_id === user.id),
    attempts: q.contact_attempts.filter((a) => a.round === q.attempt_round).length,
    form: {
      substatus: q.substatus ?? "",
      next: toAlmatyInput(q.next_reminder_at),
      desired: q.desired_dates ?? "",
    },
  };
}

// Дата напоминания вводится и показывается по времени Алматы (UTC+5, без перевода часов),
// чтобы не зависеть от часового пояса телефона или компьютера.
const ALMATY_OFFSET = "+05:00";

export function toAlmatyInput(iso: string | null): string {
  if (!iso) return "";
  return new Date(Date.parse(iso) + 5 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

export type StatusForm = { substatus: string; next: string; desired: string };

// Что не заполнено. Те же правила проверяет функция save_substatus в базе.
export function missingFields(form: StatusForm) {
  return {
    substatus: !form.substatus,
    next: !form.next,
    desired: form.substatus === "early_booking" && !form.desired.trim(),
  };
}

export function substatusArgs(id: string, form: StatusForm) {
  return {
    p_id: id,
    p_substatus: form.substatus,
    p_next: `${form.next}:00${ALMATY_OFFSET}`,
    p_desired: form.substatus === "early_booking" ? form.desired.trim() : null,
  };
}

// Коды ошибок задают функции базы (миграция переходов).
// stale: на экране устаревшие данные, страницу нужно перечитать.
export function actionError(message: string): { text: string; stale: boolean } {
  if (message.includes("cannot_take")) {
    return { text: "Эту заявку уже нельзя взять.", stale: true };
  }
  if (message.includes("attempt_today")) {
    return { text: "Сегодня попытка уже отмечена. Следующую можно отметить завтра.", stale: true };
  }
  if (message.includes("attempts_limit")) {
    return { text: "Три попытки уже отмечены.", stale: true };
  }
  if (message.includes("substatus_required")) {
    return { text: "Выберите подстатус.", stale: false };
  }
  if (message.includes("next_date_required")) {
    return { text: "Укажите дату следующего напоминания.", stale: false };
  }
  if (message.includes("desired_dates_required")) {
    return { text: "Укажите желаемые даты поездки.", stale: false };
  }
  if (message.includes("wrong_status")) {
    return { text: "Статус заявки уже изменился.", stale: true };
  }
  if (message.includes("not_a_manager")) {
    return { text: "Этого менеджера назначить нельзя. Выберите другого.", stale: false };
  }
  if (message.includes("no_access")) {
    return { text: "Нет доступа. Войдите заново.", stale: true };
  }
  return { text: "Проверьте интернет и попробуйте ещё раз.", stale: false };
}
