import Link from "next/link";
import { Check, Clock, TreePalm, X } from "lucide-react";
import { RetryButton } from "@/app/retry-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { isEnabled } from "@/lib/flags";
import {
  emptyText,
  isTodo,
  listTitle,
  statusSummary,
  toRow,
  type ListView,
  type RequestRecord,
  type RequestStatus,
} from "@/lib/requests";
import { createClient } from "@/lib/supabase/server";

const COLUMNS = "md:grid md:grid-cols-[1.3fr_1.7fr_1fr_1.5fr_1.5fr] md:items-center md:gap-3";

// Значки статусов, видны только в теме «Море».
const STATUS_ICONS: Record<RequestStatus, typeof Check> = {
  new: TreePalm,
  work: Clock,
  sold: Check,
  refused: X,
};

export function ListLoading() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Загружаем заявки…</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3" aria-hidden="true">
        <div className="h-11 animate-pulse rounded-lg bg-muted" />
        <div className="h-11 animate-pulse rounded-lg bg-muted" />
      </CardContent>
    </Card>
  );
}

function ListError() {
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

// Кто какие строки получает, решает RLS в базе: менеджеру приходят только его заявки.
export async function RequestList({ view }: { view: ListView }) {
  const user = await requireUser();
  const supabase = await createClient();
  const [requests, profiles] = await Promise.all([
    supabase
      .from("inquiries")
      .select(
        "number, tourist_name, status, substatus, next_reminder_at, refusal_reason, owner_id, inquiry_contacts(request_text)"
      )
      .order("created_at", { ascending: false }),
    supabase.from("profiles").select("id, email"),
  ]);
  if (requests.error || profiles.error) {
    console.error("Список заявок:", requests.error ?? profiles.error);
    return <ListError />;
  }

  // Связь один к одному, поэтому inquiry_contacts приходит объектом, а не списком.
  const all = requests.data as unknown as RequestRecord[];
  const managers = new Map(profiles.data.map((p) => [p.id as string, (p.email ?? p.id) as string]));
  const statuses = new Map(all.map((q) => [q.number, q.status]));
  const rows = all
    .filter((q) => view === "all" || isTodo(q.status))
    .map((q) => toRow(q, user.role, managers));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <h1>{listTitle(view, user.role)}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {isEnabled("statusSummary") && (
          <ul
            aria-label="Заявки по статусам"
            data-testid="status-summary"
            className="flex flex-wrap gap-2 text-sm"
          >
            {statusSummary(all).map((s) => (
              <li key={s.status} className="rounded-lg bg-muted px-3 py-1">
                {s.label}: <b>{s.count}</b>
              </li>
            ))}
          </ul>
        )}
        {rows.length === 0 ? (
          <>
            <p>{emptyText(user.role, all.length)}</p>
            {user.role === "admin" && (
              <Button asChild className="h-11 self-start">
                <Link href="/requests/new">+ Новая заявка</Link>
              </Button>
            )}
          </>
        ) : (
          <div className="flex flex-col">
            <div aria-hidden="true" className={`hidden border-b px-3 py-2 text-sm font-bold ${COLUMNS}`}>
              <span>Клиент</span>
              <span>Запрос</span>
              <span>Менеджер</span>
              <span>Статус</span>
              <span>Что дальше</span>
            </div>
            <ul>
              {rows.map((r) => {
                const Icon = STATUS_ICONS[statuses.get(r.number)!];
                return (
                <li key={r.number} className="border-b last:border-b-0">
                  <Link
                    href={`/requests/${r.number}`}
                    className={`flex min-h-11 flex-col gap-1 px-3 py-3 text-sm break-words hover:bg-muted ${COLUMNS}`}
                  >
                    <span className="flex items-center gap-2 font-bold">
                      <span aria-hidden="true" className="hidden size-9 shrink-0 items-center justify-center rounded-full bg-tint text-tint-foreground sea:flex">
                        <Icon className="size-[18px]" />
                      </span>
                      {r.name}
                    </span>
                    <span>{r.query}</span>
                    <span className="min-w-0 break-all">{r.manager}</span>
                    <span className="font-bold sea:self-start sea:justify-self-start sea:rounded-lg sea:bg-tint sea:px-2.5 sea:py-1 sea:text-tint-foreground md:sea:self-center">
                      {r.status}
                    </span>
                    <span className="text-muted-foreground">{r.next}</span>
                  </Link>
                </li>
                );
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
