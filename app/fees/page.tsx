import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminOnly } from "@/app/admin-only";
import { MethodForm, type Method } from "@/app/fees/method-form";
import { Header } from "@/app/header";
import { RetryButton } from "@/app/retry-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireUser } from "@/lib/auth";
import { isEnabled } from "@/lib/flags";
import {
  almatyToday,
  feeTotals,
  money,
  PAYMENT_STATUS_LABELS,
  PERIOD_LABELS,
  periodRange,
  ruDate,
  type PaymentStatus,
  type Period,
} from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { SELECT } from "@/lib/ui";

type FeeRow = {
  id: string;
  paid_on: string;
  amount_kzt: number;
  payer_name: string;
  method_id: string;
  status: PaymentStatus;
  payment_fees: { fee_kzt: number } | null;
  inquiries: { number: number } | null;
};

async function Fees({ searchParams }: Pick<PageProps<"/fees">, "searchParams">) {
  const user = await requireUser();
  if (!isEnabled("payments")) notFound();
  if (user.role !== "admin") return <AdminOnly />;
  const q = await searchParams;
  const text = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const period = (Object.hasOwn(PERIOD_LABELS, text(q.period)) ? text(q.period) : "all") as Period;
  const date = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  const range = periodRange(period, almatyToday(), date(text(q.from)), date(text(q.to)));

  const supabase = await createClient();
  let query = supabase
    .from("payments")
    .select("id, paid_on, amount_kzt, payer_name, method_id, status, payment_fees(fee_kzt), inquiries(number)")
    .in("status", ["confirmed", "pending"])
    .order("paid_on", { ascending: false });
  if (range.from) query = query.gte("paid_on", range.from);
  if (range.to) query = query.lte("paid_on", range.to);
  const [payments, methods, rates] = await Promise.all([
    query,
    supabase.from("payment_methods").select("id, name, bank, active").order("name"),
    supabase.from("payment_method_rates").select("method_id, pct"),
  ]);
  if (payments.error || methods.error || rates.error) {
    console.error("Комиссии:", payments.error ?? methods.error ?? rates.error);
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>Не удалось загрузить.</p>
        <RetryButton />
      </div>
    );
  }
  const pct = new Map(rates.data.map((r) => [r.method_id as string, Number(r.pct)]));
  const list: Method[] = methods.data.map((m) => ({ ...(m as Omit<Method, "pct">), pct: pct.get(m.id) ?? 0 }));
  const names = new Map(list.map((m) => [m.id, m.name]));
  const rows = range.error ? [] : (payments.data as unknown as FeeRow[]);
  const totals = feeTotals(
    rows.map((r) => ({
      status: r.status,
      method: names.get(r.method_id) ?? "—",
      fee: Number(r.payment_fees?.fee_kzt ?? 0),
    }))
  );

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            <h1>Комиссии банка</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm break-words">
          {/* Обычная GET-форма: период виден в адресе, ссылку можно сохранить. */}
          <form method="get" className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
            <label className="flex flex-col gap-1">
              Период
              <select name="period" defaultValue={period} className={SELECT}>
                {Object.entries(PERIOD_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              С
              <Input
                type="date"
                name="from"
                defaultValue={text(q.from)}
                // Safari рисует в пустом поле сегодняшнее число.
                className={`h-11 ${text(q.from) ? "" : "text-muted-foreground opacity-60"}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              По
              <Input
                type="date"
                name="to"
                defaultValue={text(q.to)}
                // Safari рисует в пустом поле сегодняшнее число.
                className={`h-11 ${text(q.to) ? "" : "text-muted-foreground opacity-60"}`}
              />
            </label>
            <Button type="submit" className="h-11">
              Показать
            </Button>
          </form>
          {range.error ? (
            <p role="alert" className="font-bold">
              Дата «с» позже даты «по».
            </p>
          ) : (
            <>
              <p>
                Всего комиссий: <b>{money(totals.total)} ₸</b>
              </p>
              {totals.byMethod.map((m) => (
                <p key={m.method}>
                  {m.method}: {money(m.fee)} ₸
                </p>
              ))}
              <p className="text-muted-foreground">Ждут подтверждения: {money(totals.pending)} ₸</p>
              {rows.length === 0 && <p>Платежей за этот период нет.</p>}
              <ul>
                {rows.map((r) => (
                  <li key={r.id} className="border-b last:border-b-0">
                    <Link href={`/requests/${r.inquiries?.number}`} className="flex min-h-11 flex-col gap-1 py-3 hover:bg-muted">
                      <span className="font-bold">
                        {r.payer_name}: комиссия {money(Number(r.payment_fees?.fee_kzt ?? 0))} ₸
                      </span>
                      <span>
                        {ruDate(r.paid_on)} · {names.get(r.method_id)} · платеж {money(Number(r.amount_kzt))} ₸ ·{" "}
                        {PAYMENT_STATUS_LABELS[r.status]}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            <h2>Способы оплаты и проценты</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">Новый процент действует только на новые платежи.</p>
          {list.map((m) => (
            <MethodForm key={m.id} method={m} />
          ))}
          <MethodForm />
        </CardContent>
      </Card>
    </>
  );
}

export default function FeesPage({ searchParams }: PageProps<"/fees">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-10">
      <Suspense fallback={<p role="status">Загружаем…</p>}>
        <Header />
        <Fees searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
