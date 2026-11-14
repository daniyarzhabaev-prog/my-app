import { Webhook } from "standardwebhooks";
import { sendSms } from "@/lib/smsc";

// Логика Send SMS Hook от Supabase: проверка подписи Standard Webhooks и отправка через SMSC.
// Вынесена из роута, чтобы тестироваться без сети.

export type HookDeps = {
  // SEND_SMS_HOOK_SECRET в формате "v1,whsec_<base64>"
  secret: string | undefined;
  smscLogin: string | undefined;
  smscPassword: string | undefined;
  fetchImpl?: typeof fetch;
};

export type HookResult = { status: number; body: Record<string, unknown> };

const fail = (status: number, message: string): HookResult => ({
  status,
  body: { error: { http_code: status, message } },
});

export function verifySignature(
  secret: string,
  rawBody: string,
  headers: Record<string, string>
): boolean {
  try {
    // Supabase отдаёт секрет как "v1,whsec_<base64>", библиотеке нужна часть после префикса.
    new Webhook(secret.replace("v1,whsec_", "")).verify(rawBody, headers);
    return true;
  } catch {
    return false;
  }
}

export async function handleSendSmsHook(
  rawBody: string,
  headers: Record<string, string>,
  deps: HookDeps
): Promise<HookResult> {
  // Без секрета ничего не отправляем: иначе хук был бы открыт всем.
  if (!deps.secret) return fail(500, "Хук не настроен");

  if (!verifySignature(deps.secret, rawBody, headers)) return fail(401, "Неверная подпись");

  let phone: unknown;
  let otp: unknown;
  try {
    const payload = JSON.parse(rawBody);
    // При добавлении телефона (phone_change) новый номер лежит в user.new_phone,
    // а user.phone ещё пустой или старый. Код нужно слать на новый номер.
    const pending = payload?.user?.new_phone;
    phone = typeof pending === "string" && pending ? pending : payload?.user?.phone;
    otp = payload?.sms?.otp;
  } catch {
    return fail(400, "Некорректное тело запроса");
  }
  if (typeof phone !== "string" || typeof otp !== "string" || !phone || !otp) {
    return fail(400, "Некорректное тело запроса");
  }

  if (!deps.smscLogin || !deps.smscPassword) return fail(500, "SMS-провайдер не настроен");

  const result = await sendSms(phone, otp, {
    login: deps.smscLogin,
    password: deps.smscPassword,
    fetchImpl: deps.fetchImpl,
  });
  if (!result.ok) return fail(500, "Не удалось отправить SMS");
  return { status: 200, body: {} };
}
