// НЕ ИСПОЛЬЗУЕТСЯ интерфейсом: рабочий вход по телефону идёт через Supabase
// (auth.updateUser + auth.verifyOtp, SMS доставляет хук app/api/hooks/send-sms).
// Оставлено как запасной вариант собственной проверки кодов (lib/verification.ts).
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPhoneVerification } from "@/lib/phone-verification";
import { normalizePhone, type Channel } from "@/lib/verification";

// POST { phone: "+77001112233", channel?: "whatsapp" | "sms" }
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const phone = normalizePhone(body?.phone);
  if (!phone) return NextResponse.json({ error: "invalid_phone" }, { status: 400 });
  const channel: Channel = body?.channel === "sms" ? "sms" : "whatsapp";

  let verification;
  try {
    verification = getPhoneVerification();
  } catch {
    return NextResponse.json({ error: "verification_unavailable" }, { status: 503 });
  }

  const result = await verification.issueCode(phone, channel, data.user.id);
  if (!result.ok) return NextResponse.json({ error: result.reason }, { status: 429 });
  return NextResponse.json({ ok: true, expiresAt: result.expiresAt.toISOString() });
}
