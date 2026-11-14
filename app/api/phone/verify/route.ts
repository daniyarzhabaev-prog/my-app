// НЕ ИСПОЛЬЗУЕТСЯ интерфейсом: рабочий вход по телефону идёт через Supabase
// (auth.updateUser + auth.verifyOtp, SMS доставляет хук app/api/hooks/send-sms).
// Оставлено как запасной вариант собственной проверки кодов (lib/verification.ts).
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPhoneVerification } from "@/lib/phone-verification";
import { getServerDb } from "@/lib/server-db";
import { confirmPhone } from "@/lib/code-store-pg";
import { normalizePhone } from "@/lib/verification";

const STATUS = { not_found: 400, used: 400, invalid: 400, expired: 410, locked: 429 } as const;

// POST { phone: "+77001112233", code: "123456" }
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const phone = normalizePhone(body?.phone);
  const code = typeof body?.code === "string" ? body.code : "";
  if (!phone || !code) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  let verification;
  try {
    verification = getPhoneVerification();
  } catch {
    return NextResponse.json({ error: "verification_unavailable" }, { status: 503 });
  }

  const result = await verification.verifyCode(phone, code, data.user.id);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.reason, attemptsLeft: result.attemptsLeft },
      { status: STATUS[result.reason] }
    );
  }

  await confirmPhone(getServerDb(), data.user.id, phone);
  return NextResponse.json({ ok: true });
}
