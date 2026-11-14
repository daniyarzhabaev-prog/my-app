import { handleSendSmsHook } from "@/lib/send-sms-hook";

// Supabase Send SMS Hook. Код выдаёт и проверяет Supabase, мы только доставляем SMS.
// Runtime: Node.js (по умолчанию; при включённом Cache Components `runtime` не задаётся).
// Секреты только из env: SEND_SMS_HOOK_SECRET, SMSC_LOGIN, SMSC_PASSWORD.
export async function POST(request: Request) {
  // Подпись считается по сырому телу, поэтому читаем его как текст.
  const rawBody = await request.text();
  const headers = {
    "webhook-id": request.headers.get("webhook-id") ?? "",
    "webhook-timestamp": request.headers.get("webhook-timestamp") ?? "",
    "webhook-signature": request.headers.get("webhook-signature") ?? "",
  };

  const { status, body } = await handleSendSmsHook(rawBody, headers, {
    secret: process.env.SEND_SMS_HOOK_SECRET,
    smscLogin: process.env.SMSC_LOGIN,
    smscPassword: process.env.SMSC_PASSWORD,
  });
  return Response.json(body, { status });
}
