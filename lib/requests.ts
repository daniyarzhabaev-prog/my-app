// Список заявок: что показывать в каждой строке. Без обращений к базе, чтобы проверять тестами.

export type Role = "admin" | "user";
export type ListView = "todo" | "all";
export type RequestStatus = "new" | "work" | "sold" | "refused";

export type RequestRecord = {
  number: number;
  tourist_name: string;
  status: RequestStatus;
  substatus: string | null;
  next_reminder_at: string | null;
  refusal_reason: string | null;
  owner_id: string | null;
  // Пусто, пока менеджер не взял заявку: так решает RLS в базе.
  inquiry_contacts: { request_text: string } | null;
};

export type RequestRow = {
  number: number;
  name: string;
  query: string;
  manager: string;
  status: string;
  next: string;
};

const STATUS_LABELS: Record<RequestStatus, string> = {
  new: "Новая",
  work: "В работе",
  sold: "Продан",
  refused: "Отказ",
};

export const SUBSTATUS_LABELS: Record<string, string> = {
  considering: "Рассматривает подборку",
  visit: "Приедет в офис",
  no_answer: "Не отвечает",
  call_back: "Перезвонить",
  early_booking: "Раннее бронирование",
};

export const REFUSAL_LABELS: Record<string, string> = {
  bought_elsewhere: "Купил(а) в другом агентстве",
  vacation_cancelled: "Отмена отпуска",
  changed_mind: "Передумал",
  no_response: "Турист не отвечает",
  irrelevant: "Неактуально",
  duplicate: "Дубль",
  other_discount: "Другой агент дал скидку",
  budget: "Несоответствие бюджета",
  unqualified: "Неквалифицированный лид",
  archive: "Архив",
  wrong_number: "Неверный номер",
  other: "Другое",
};

// В списке дел только то, по чему ещё нужно что-то сделать.
export function isTodo(status: RequestStatus) {
  return status === "new" || status === "work";
}

function statusLabel(q: RequestRecord) {
  const detail =
    q.status === "work" && q.substatus
      ? SUBSTATUS_LABELS[q.substatus]
      : q.status === "refused" && q.refusal_reason
        ? REFUSAL_LABELS[q.refusal_reason]
        : undefined;
  return detail ? `${STATUS_LABELS[q.status]} · ${detail}` : STATUS_LABELS[q.status];
}

function nextStep(q: RequestRecord) {
  if (q.status === "new") {
    return q.owner_id ? "Ждёт, пока менеджер возьмёт" : "Нужно назначить менеджера";
  }
  if (q.status !== "work") return "";
  if (!q.next_reminder_at) return "Взята, ждёт обработки";
  const date = new Date(q.next_reminder_at).toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Asia/Almaty",
  });
  return `Напомнить ${date}`;
}

export function toRow(q: RequestRecord, role: Role, managers: Map<string, string>): RequestRow {
  const hidden = role === "user" && q.status === "new";
  return {
    number: q.number,
    name: q.tourist_name,
    query: hidden
      ? "Запрос откроется после «Взять в работу»"
      : q.inquiry_contacts?.request_text || "Запрос не указан",
    manager: q.owner_id ? (managers.get(q.owner_id) ?? "—") : "Без менеджера",
    status: statusLabel(q),
    next: nextStep(q),
  };
}

// Сколько заявок в каждом статусе. Считаем по тем заявкам, которые человек уже видит (за это отвечает RLS).
export function statusSummary(records: Pick<RequestRecord, "status">[]) {
  const counts: Record<RequestStatus, number> = { new: 0, work: 0, sold: 0, refused: 0 };
  for (const r of records) counts[r.status] += 1;
  return (Object.keys(STATUS_LABELS) as RequestStatus[]).map((status) => ({
    status,
    label: STATUS_LABELS[status],
    count: counts[status],
  }));
}

export function listTitle(view: ListView, role: Role) {
  if (view === "todo") return "Список дел";
  return role === "admin" ? "Все заявки" : "Мои заявки";
}

// total: сколько заявок этот человек вообще видит.
export function emptyText(role: Role, total: number) {
  if (total > 0) return "Незакрытых дел нет";
  return role === "admin" ? "Заявок пока нет" : "Вам пока не назначены заявки";
}
