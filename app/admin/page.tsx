import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

async function Users() {
  // Проверка роли на сервере: не админа отправляем на главную.
  await requireAdmin();

  const supabase = await createClient();
  const { data: profiles, error } = await supabase
    .from("profiles")
    .select("id, email, role, created_at")
    .order("created_at", { ascending: true });

  if (error) {
    return (
      <p className="rounded-lg border border-foreground px-3 py-2 text-sm font-bold">
        Ошибка: {error.message}
      </p>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Пользователи ({profiles.length})</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2">
          {profiles.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
              <span>{p.email ?? p.id}</span>
              <Badge variant={p.role === "admin" ? "default" : "secondary"}>
                {p.role === "admin" ? "Администратор" : "Пользователь"}
              </Badge>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export default function AdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 sm:p-12">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Администрирование</h1>
        <Link href="/" className="text-sm underline">
          ← К запросам
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Загрузка…</p>}>
        <Users />
      </Suspense>
    </main>
  );
}
