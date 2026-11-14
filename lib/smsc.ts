// Отправка SMS через SMSC.kz. Без сети в тестах: fetch подменяется.
// Нигде не логируем код, номер, логин и пароль.

export type SmscResult = { ok: true } | { ok: false; reason: string };

export type SmscOptions = {
  login: string;
  password: string;
  fetchImpl?: typeof fetch;
};

const SMSC_URL = "https://smsc.kz/sys/send.php";

export function buildMessage(otp: string) {
  return `Код входа: ${otp}. Никому не сообщайте.`;
}

// "+77001112233" -> "77001112233" (SMSC принимает только цифры)
export function phoneDigits(phone: string): string | null {
  const digits = phone.replace(/^\+/, "");
  return /^\d{10,15}$/.test(digits) ? digits : null;
}

export async function sendSms(phone: string, otp: string, opts: SmscOptions): Promise<SmscResult> {
  const phones = phoneDigits(phone);
  if (!phones) return { ok: false, reason: "invalid_phone" };

  const doFetch = opts.fetchImpl ?? fetch;
  // Логин и пароль только в теле запроса, не в URL.
  const body = new URLSearchParams({
    login: opts.login,
    psw: opts.password,
    phones,
    mes: buildMessage(otp),
    fmt: "3", // ответ в JSON
    charset: "utf-8", // по умолчанию SMSC ждёт windows-1251, а у нас кириллица в UTF-8
  });

  let response: Response;
  try {
    response = await doFetch(SMSC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
  } catch {
    return { ok: false, reason: "network_error" };
  }

  if (!response.ok) return { ok: false, reason: `http_${response.status}` };

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, reason: "bad_response" };
  }

  if (data && typeof data === "object" && "error" in data) {
    const code = (data as { error_code?: unknown }).error_code;
    return { ok: false, reason: typeof code === "number" ? `smsc_error_${code}` : "smsc_error" };
  }
  return { ok: true };
}
