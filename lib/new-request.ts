// Новая заявка: проверка ввода и ключ повтора. Без обращений к базе, чтобы проверять тестами.

// 11 цифр, как в макете. «8 777 …» и «+7 777 …» это один номер.
export function parsePhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-()]/g, "");
  if (!/^\+?\d{11}$/.test(cleaned)) return null;
  if (cleaned.startsWith("8")) return `+7${cleaned.slice(1)}`;
  return cleaned.startsWith("+") ? cleaned : `+${cleaned}`;
}

export type NewRequest = {
  p_name: string;
  p_phone: string;
  p_request: string;
  p_owner: string | null;
};

export type Attempt = { key: string; payload: string };

// «Повторить» с теми же данными отправляет прежний ключ, и база не создаёт дубль.
// Если данные изменили, ключ новый: иначе база вернула бы старую заявку и правки пропали бы.
export function attemptFor(
  previous: Attempt | null,
  request: NewRequest,
  makeKey: () => string
): Attempt {
  const payload = JSON.stringify(request);
  return previous?.payload === payload ? previous : { key: makeKey(), payload };
}

// Коды ошибок задаёт функция create_inquiry в базе.
export function saveErrorText(message: string) {
  if (message.includes("phone_required")) return "Введите телефон.";
  if (message.includes("not_a_manager")) return "Этого менеджера назначить нельзя. Выберите другого.";
  if (message.includes("no_active_season")) return "Нет активного сезона. Сообщите руководителю.";
  if (message.includes("no_access")) return "Нет доступа. Войдите заново.";
  return "Проверьте интернет и нажмите «Повторить». Введённые данные остались на экране.";
}
