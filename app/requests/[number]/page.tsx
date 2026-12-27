import Link from "next/link";
import { Suspense } from "react";
import { Payments } from "@/app/requests/[number]/payments";
import { AssignBlock } from "@/app/requests/[number]/assign-block";
import { ReopenButton } from "@/app/requests/[number]/reopen-button";
import { StatusBlock } from "@/app/requests/[number]/status-block";
import { TakeButton } from "@/app/requests/[number]/take-button";
import { RetryButton } from "@/app/retry-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { isEnabled } from "@/lib/flags";
import { parseNumber, toCard, type CardRecord } from "@/lib/request-card";
import { createClient } from "@/lib/supabase/server";

function BackButton({ label }: { label: string }) {
  return (
    <Button asChild variant="outline" className="h-11 self-start">
      <Link href="/todo">{label}</Link>
    </Button>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <h1>{title}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3">{children}</CardContent>
    </Card>
  );
}

function LoadError() {
  return (
    <Notice title="Не удалось загрузить">
      <p role="alert">Проверьте интернет и попробуйте ещё раз.</p>
      <RetryButton />
      <BackButton label="← К списку" />
    </Notice>
  );
}

// Кто что получает, решает база (RLS): здесь только показываем то, что пришло.
async function RequestCard({ params }: Pick<PageProps<"/requests/[number]">, "params">) {
  const { number: raw } = await params;
  const user = await requireUser();
  const number = parseNumber(raw);
  const missing = (
    <Notice title="Заявка не найдена">
      <BackButton label="Вернуться в список" />
    </Notice>
  );
  if (!number) return missing;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inquiries")
    .select(
      "id, number, tourist_name, status, substatus, next_reminder_at, refusal_reason, owner_id, desired_dates, attempt_round, departure_date, tour_currency, tour_price, contact_attempts(round), inquiry_contacts(contact, request_text)"
    )
    .eq("number", number)
    .maybeSingle();
  if (error) {
    console.error("Заявка:", error);
    return <LoadError />;
  }

  if (!data) {
    const access = await supabase.rpc("inquiry_access", { p_number: number });
    if (access.error) {
      console.error("Доступ к заявке:", access.error);
      return <LoadError />;
    }
    if (access.data !== "denied") return missing;
    return (
      <Notice title="Нет доступа">
        <p>Эта заявка назначена другому менеджеру.</p>
        <BackButton label="К моему списку" />
      </Notice>
    );
  }

  const profiles = await supabase.from("profiles").select("id, email, role").order("email");
  if (profiles.error) {
    console.error("Заявка, менеджеры:", profiles.error);
    return <LoadError />;
  }
  const record = data as unknown as CardRecord;
  const names = new Map(profiles.data.map((p) => [p.id as string, (p.email ?? p.id) as string]));
  const card = toCard(record, user, names);
  const others = profiles.data
    .filter((p) => p.role === "user" && p.id !== record.owner_id)
    .map((p) => ({ id: p.id as string, label: (p.email ?? p.id) as string }));

  return (
    <>
      <Card>
        <CardHeader>
          <p className="text-sm text-muted-foreground">Заявка № {number}</p>
          <CardTitle className="text-lg break-words">
            <h1>{card.title}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3 break-words">
          <p className="max-w-full">
            {card.phone} · {card.query}
          </p>
          <p className="max-w-full break-all">
            Менеджер: {card.manager}. {card.next}
          </p>
          {card.sale && <p className="max-w-full">{card.sale}</p>}
          {card.canReopen && <ReopenButton key={card.id} id={card.id} />}
          <BackButton label="← К списку" />
        </CardContent>
      </Card>

      {card.canWork && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              <h2>Статус заявки</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StatusBlock
              key={card.id}
              id={card.id}
              saved={card.form}
              attempts={card.attempts}
              tenge={isEnabled("payments")}
            />
          </CardContent>
        </Card>
      )}

      {record.status === "sold" && isEnabled("payments") && (
        <Payments id={record.id} role={user.role} name={record.tourist_name} />
      )}

      {card.canAssign && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              <h2>Назначить менеджера</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {/* key: сообщения одной заявки не должны попасть на другую. */}
            <AssignBlock key={card.id} id={card.id} managers={others} />
          </CardContent>
        </Card>
      )}

      {card.isNew && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              <h2>Новая заявка</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p>Телефон и запрос откроются менеджеру, когда заявка будет взята в работу.</p>
            {card.canTake && <TakeButton key={card.id} id={card.id} />}
            {user.role === "admin" && <p>Взять в работу может назначенный менеджер.</p>}
          </CardContent>
        </Card>
      )}
    </>
  );
}

// Без общего меню: только заявка и кнопка «К списку».
export default function RequestPage({ params }: PageProps<"/requests/[number]">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-10">
      <Suspense fallback={<p role="status">Загружаем заявку…</p>}>
        <RequestCard params={params} />
      </Suspense>
    </main>
  );
}
