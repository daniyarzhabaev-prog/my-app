// Страница заявки: что на ней показывать. Без обращений к базе, чтобы проверять тестами.
import { toRow, type RequestRecord, type Role } from "@/lib/requests";

export type CardRecord = Omit<RequestRecord, "inquiry_contacts"> & {
  id: string;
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
  };
}

// Коды ошибок задают функции assign_inquiry и take_inquiry в базе.
// stale: на экране устаревшие данные, страницу нужно перечитать.
export function actionError(message: string): { text: string; stale: boolean } {
  if (message.includes("cannot_take")) {
    return { text: "Эту заявку уже нельзя взять.", stale: true };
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
