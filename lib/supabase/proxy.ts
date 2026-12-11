import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safePath } from "@/lib/next-path";

// Обновляет сессию в cookie и отправляет неавторизованных на /login.
// Это только первый заслон: реальные проверки доступа делаются на сервере
// в страницах и в RLS базы.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data } = await supabase.auth.getClaims();
  const path = request.nextUrl.pathname;
  // /api/hooks/ вызывает Supabase без сессии: эти роуты сами проверяют подпись запроса.
  // /api/health открыт для мониторинга: он не отдаёт данных, только состояние.
  // Остальные /api/* (например /api/phone/*) по-прежнему требуют входа.
  const isPublic =
    path.startsWith("/login") ||
    path.startsWith("/auth") ||
    path.startsWith("/api/hooks/") ||
    path === "/api/health";

  if (!data?.claims && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    // Запоминаем, куда шли. Главную не запоминаем: на неё и так попадают после входа.
    const next = safePath(path + request.nextUrl.search);
    if (next && next !== "/") url.searchParams.set("next", next);
    return NextResponse.redirect(url);
  }
  return response;
}
