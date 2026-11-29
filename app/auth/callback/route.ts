import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { SupabaseClient, User, UserIdentity } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { canLinkIdentity } from "@/lib/link-identity";
import { NEXT_COOKIE, safePath } from "@/lib/next-path";

// Supabase сам связывает способы входа с одной почтой в один аккаунт.
// Здесь мы дополнительно не оставляем привязанным способ входа, у которого
// почта или номер не подтверждены (или не совпадают с аккаунтом).
async function ensureIdentityIsLinkable(supabase: SupabaseClient, user: User) {
  const identities = user.identities ?? [];
  // Единственный способ входа: привязывать нечего.
  if (identities.length < 2) return true;

  // Входящий способ входа: тот, которым вошли последним.
  const incoming: UserIdentity = [...identities].sort(
    (a, b) =>
      new Date(b.last_sign_in_at ?? 0).getTime() -
      new Date(a.last_sign_in_at ?? 0).getTime()
  )[0];
  const data = incoming.identity_data ?? {};

  const ok = canLinkIdentity(
    { email: user.email, phone: user.phone },
    {
      provider: incoming.provider,
      email: typeof data.email === "string" ? data.email : null,
      phone: typeof data.phone === "string" ? data.phone : null,
      verified: data.email_verified === true || data.phone_verified === true,
    }
  );
  if (ok) return true;

  // Неподтверждённое не привязываем: отвязываем и выходим.
  await supabase.auth.unlinkIdentity(incoming);
  return false;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const cookieStore = await cookies();
  const next = safePath(cookieStore.get(NEXT_COOKIE)?.value);
  // Адрес не теряем и при отказе: человек может сразу войти снова.
  const retry = next ? `&next=${encodeURIComponent(next)}` : "";

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (!(await ensureIdentityIsLinkable(supabase, data.user))) {
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?error=unverified${retry}`);
      }
      cookieStore.delete(NEXT_COOKIE);
      return NextResponse.redirect(`${origin}${next ?? "/"}`);
    }
  }
  return NextResponse.redirect(`${origin}/login?error=auth${retry}`);
}
