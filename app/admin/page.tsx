import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { backupStatus } from "@/lib/backup-status";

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

async function LastBackup() {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("backup_runs")
    .select("finished_at")
    .order("finished_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("Дата последней копии:", error);
    return (
      <p role="alert" className="rounded-lg border border-foreground px-3 py-2 text-sm font-bold">
        Не удалось узнать дату последней копии
      </p>
    );
  }

  const status = backupStatus(data?.finished_at ?? null);
  return (
    <Card role={status.stale ? "alert" : undefined}>
      <CardHeader>
        <CardTitle className="text-lg">Резервная копия</CardTitle>
      </CardHeader>
      <CardContent>
        <p className={`text-sm ${status.stale ? "font-bold" : ""}`} data-testid="last-backup">
          Последняя успешная копия: {status.text}
        </p>
      </CardContent>
    </Card>
  );
}

export default function AdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 sm:p-12">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Администрирование</h1>
        <Link href="/" className="inline-flex min-h-11 items-center text-sm underline">
          ← К запросам
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Загрузка…</p>}>
        <LastBackup />
      </Suspense>
      <Suspense fallback={<p className="text-muted-foreground">Загрузка…</p>}>
        <Users />
      </Suspense>
    </main>
  );
}
