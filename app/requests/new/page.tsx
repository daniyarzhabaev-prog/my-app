import { Suspense } from "react";
import { Header } from "@/app/header";
import { RetryButton } from "@/app/retry-button";
import { NewRequestForm } from "@/app/requests/new/new-request-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// Список менеджеров нужен только руководителю.
async function Form() {
  const user = await requireUser();
  if (user.role !== "admin") return <NewRequestForm isAdmin={false} managers={[]} />;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email")
    .eq("role", "user")
    .order("email");
  if (error) {
    console.error("Список менеджеров:", error);
    return (
      <Card role="alert">
        <CardHeader>
          <CardTitle className="text-lg">Не удалось загрузить</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          <p>Проверьте интернет и попробуйте ещё раз.</p>
          <RetryButton />
        </CardContent>
      </Card>
    );
  }
  const managers = data.map((p) => ({ id: p.id as string, label: (p.email ?? p.id) as string }));
  return <NewRequestForm isAdmin managers={managers} />;
}

export default function NewRequestPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-10">
      <Suspense fallback={<p>Загружаем…</p>}>
        <Header />
        <Form />
      </Suspense>
    </main>
  );
}
