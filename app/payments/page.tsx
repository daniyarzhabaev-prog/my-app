import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminOnly } from "@/app/admin-only";
import { Header } from "@/app/header";
import { RetryButton } from "@/app/retry-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { isEnabled } from "@/lib/flags";
import { missingReceipts, money, ruDate, summary } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

type Row = {
  number: number;
  tourist_name: string;
  tour_price: number;
  tour_currency: string;
  departure_date: string | null;
  payments: { status: string; amount_cur: number; amount_kzt: number; receipt_at: string | null }[];
};

async function List() {
  const user = await requireUser();
  if (!isEnabled("payments")) notFound();
  if (user.role !== "admin") return <AdminOnly />;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inquiries")
    .select(
      "number, tourist_name, tour_price, tour_currency, departure_date, payments(status, amount_cur, amount_kzt, receipt_at)"
    )
    .eq("status", "sold")
    .order("departure_date");
  if (error) {
    console.error("Оплаты:", error);
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>Не удалось загрузить.</p>
        <RetryButton />
      </div>
    );
  }
  const rows = data as unknown as Row[];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <h1>Оплаты по турам</h1>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 && <p>Проданных туров пока нет.</p>}
        <ul>
          {rows.map((q) => {
            const s = summary(Number(q.tour_price), q.payments);
            const noReceipt = missingReceipts(q.payments);
            return (
              <li key={q.number} className="border-b last:border-b-0">
                <Link href={`/requests/${q.number}`} className="flex min-h-11 flex-col gap-1 px-3 py-3 text-sm break-words hover:bg-muted">
                  <span className="font-bold">{q.tourist_name}</span>
                  <span>
                    Тур {money(Number(q.tour_price))} {q.tour_currency}, оплачено {money(s.paid)},{" "}
                    {s.rest < 0 ? "переплата" : "остаток"} <b>{money(Math.abs(s.rest))}</b>
                  </span>
                  <span className="text-muted-foreground">
                    Вылет {q.departure_date ? ruDate(q.departure_date) : "не указан"}
                    {noReceipt > 0 && ` · чеков не пробито: ${noReceipt}`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

export default function PaymentsPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-10">
      <Suspense fallback={<p role="status">Загружаем…</p>}>
        <Header />
        <List />
      </Suspense>
    </main>
  );
}
