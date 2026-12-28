// Страница заявки: что на ней показывать. Без обращений к базе, чтобы проверять тестами.
import { REFUSAL_LABELS, toRow, type RequestRecord, type Role } from "@/lib/requests";

export type CardRecord = Omit<RequestRecord, "inquiry_contacts"> & {
  id: string;
  desired_dates: string | null;
  attempt_round: number;
  departure_date: string | null;
  tour_currency: string | null;
  tour_price: number | null;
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
  const own = user.role === "admin" || q.owner_id === user.id;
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
    canWork: q.status === "work" && own,
    canReopen: q.status === "refused" && own,
    sale: q.status === "sold" ? saleText(q) : null,
    attempts: q.contact_attempts.filter((a) => a.round === q.attempt_round).length,
    form: {
      substatus: q.substatus ?? "",
      next: toAlmatyInput(q.next_reminder_at),
      desired: q.desired_dates ?? "",
    },
  };
}

function saleText(q: CardRecord) {
  const departure = q.departure_date?.split("-").reverse().join(".");
  const price = Number(q.tour_price).toLocaleString("ru-RU", { maximumFractionDigits: 2 });
  return `Вылет ${departure}, цена ${price} ${q.tour_currency}`;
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

export type SaleForm = { departure: string; currency: string; price: string };

// Цену вводят как удобно: «2 000», «1999,50». null, если это не цена.
// Не больше 10 цифр до запятой и 2 после: столько хранит база.
export function parsePrice(raw: string): string | null {
  const price = raw.replace(/\s/g, "").replace(",", ".");
  return /^\d{1,10}(\.\d{1,2})?$/.test(price) && Number(price) > 0 ? price : null;
}

// Те же поля требует функция sell_inquiry в базе.
export function missingSaleFields(form: SaleForm) {
  return {
    departure: !form.departure,
    currency: !form.currency,
    price: parsePrice(form.price) === null,
  };
}

export function saleArgs(id: string, form: SaleForm) {
  return {
    p_id: id,
    p_departure: form.departure,
    p_currency: form.currency,
    p_price: parsePrice(form.price),
  };
}

// «Турист не отвечает» только после трёх попыток; то же проверяет refuse_inquiry.
export function refusalOptions(attempts: number) {
  return Object.entries(REFUSAL_LABELS).map(([value, label]) => {
    const disabled = value === "no_response" && attempts < 3;
    return { value, label: disabled ? `${label} (нужно 3 попытки)` : label, disabled };
  });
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
  if (message.includes("payment_exists")) {
    return {
      text: "Платеж уже сохранен с прежними данными. Проверьте список: если нужен еще один, нажмите «Добавить платеж» снова.",
      stale: true,
    };
  }
  if (message.includes("currency_changed")) {
    return { text: "Валюта тура изменилась. Проверьте данные и введите заново.", stale: true };
  }
  if (message.includes("iin_invalid")) {
    return { text: "ИИН должен состоять из 12 цифр.", stale: false };
  }
  if (message.includes("payer_required")) {
    return { text: "Укажите плательщика.", stale: false };
  }
  if (message.includes("date_invalid")) {
    return { text: "Дата оплаты не может быть в будущем.", stale: false };
  }
  if (message.includes("method_required")) {
    return { text: "Выберите способ оплаты.", stale: false };
  }
  if (message.includes("amount_required")) {
    return { text: "Укажите сумму больше нуля.", stale: false };
  }
  if (message.includes("rate_required")) {
    return { text: "Укажите курс больше нуля.", stale: true };
  }
  if (message.includes("has_debt")) {
    return { text: "Есть остаток по туру, отметить полную оплату нельзя.", stale: true };
  }
  if (message.includes("rest_too_big")) {
    return { text: "Так закрыть можно только остаток меньше 1.", stale: true };
  }
  if (message.includes("price_required")) {
    return { text: "Укажите новую цену больше нуля.", stale: false };
  }
  if (message.includes("price_same")) {
    return { text: "Новая цена не отличается от текущей.", stale: false };
  }
  if (message.includes("price_pending")) {
    return { text: "Уже есть запрос на изменение цены.", stale: true };
  }
  if (message.includes("currency_required")) {
    return { text: "Выберите другую валюту.", stale: false };
  }
  if (message.includes("method_exists")) {
    return { text: "Такой способ оплаты уже есть.", stale: false };
  }
  if (message.includes("method_invalid")) {
    return { text: "Укажите название и процент от 0 до 100.", stale: false };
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
  if (message.includes("sale_fields_required")) {
    return { text: "Укажите дату вылета, валюту и цену тура.", stale: false };
  }
  // reason_required приходит и из отказа, и из платежей.
  if (message.includes("reason_required")) {
    return { text: "Укажите причину.", stale: false };
  }
  if (message.includes("three_attempts_required")) {
    return { text: "«Турист не отвечает» можно выбрать после трёх попыток.", stale: true };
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
