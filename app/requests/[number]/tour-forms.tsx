"use client";

import { useState } from "react";
import { Messages } from "@/app/requests/[number]/messages";
import type { PriceRequest } from "@/app/requests/[number]/payments";
import { useAction } from "@/app/requests/[number]/use-action";
import { Field, SELECT } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CURRENCIES, isLive, money, parseNumberInput, ruDate, type Payment, type ScheduleRow } from "@/lib/payments";

export function ScheduleForm({ id, currency, saved }: { id: string; currency: string; saved: ScheduleRow[] }) {
  const { run, pending, error, done } = useAction();
  const [rows, setRows] = useState(saved.map((r) => ({ date: r.due_date, amount: String(r.amount) })));
  const [checked, setChecked] = useState(false);
  const set = (i: number, patch: Partial<{ date: string; amount: string }>) =>
    setRows((all) => all.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  const repeated = (date: string) => rows.filter((r) => r.date === date).length > 1;

  function save(e: React.FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (rows.some((r) => !r.date || repeated(r.date) || parseNumberInput(r.amount) === null)) return;
    run(
      "save_payment_schedule",
      { p_id: id, p_rows: rows.map((r) => ({ date: r.date, amount: parseNumberInput(r.amount) })) },
      "График сохранен"
    );
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-3">
      {rows.length === 0 && <p className="text-sm">Графика нет: он необязателен.</p>}
      {rows.map((r, i) => (
        <div key={i} className="grid gap-2 border-b pb-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field
            id={`due-${i}`}
            label="Оплатить до"
            type="date"
            value={r.date}
            onChange={(e) => set(i, { date: e.target.value })}
            error={checked && (!r.date ? "Укажите дату." : repeated(r.date) && "Эта дата уже есть.")}
          />
          <Field
            id={`part-${i}`}
            label={`Сумма, ${currency}`}
            inputMode="decimal"
            value={r.amount}
            onChange={(e) => set(i, { amount: e.target.value })}
            error={checked && parseNumberInput(r.amount) === null && "Укажите сумму."}
          />
          <Button type="button" variant="outline" className="h-11" onClick={() => setRows(rows.filter((_, n) => n !== i))}>
            Убрать
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={() => setRows([...rows, { date: "", amount: "" }])}>
          + Добавить срок
        </Button>
        <Button type="submit" className="h-11" disabled={pending}>
          {pending ? "Сохраняем…" : "Сохранить график"}
        </Button>
      </div>
      <Messages error={error} done={done} />
    </form>
  );
}

export function PriceBlock(p: {
  id: string;
  admin: boolean;
  price: number;
  currency: string;
  requests: PriceRequest[];
}) {
  const { run, pending, error, done } = useAction();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [reason, setReason] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [checked, setChecked] = useState(false);
  const waiting = p.requests.find((r) => r.status === "pending");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (parseNumberInput(price) === null || !reason.trim()) return;
    const ok = await run(
      "request_price",
      { p_id: p.id, p_price: parseNumberInput(price), p_reason: reason.trim(), p_currency: p.currency },
      p.admin ? "Цена изменена" : "Отправлено на согласование"
    );
    if (ok) {
      setOpen(false);
      setPrice("");
      setReason("");
      setChecked(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      {waiting && (
        <div className="flex flex-col gap-2 rounded-lg border border-foreground p-3">
          <p className="font-bold">
            На согласовании: {money(Number(waiting.old_price))} → {money(Number(waiting.new_price))} {p.currency}
          </p>
          <p>Причина: {waiting.reason}</p>
          {p.admin && (
            <>
              <Button className="h-11 self-start" disabled={pending} onClick={() => run("decide_price", { p_request: waiting.id, p_approve: true })}>
                Согласовать
              </Button>
              <Field
                id="price-reject"
                label="Причина отказа"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
              <Button
                variant="outline"
                className="h-11 self-start"
                disabled={pending}
                onClick={() => run("decide_price", { p_request: waiting.id, p_approve: false, p_reason: rejectReason })}
              >
                Отклонить
              </Button>
            </>
          )}
        </div>
      )}
      {!waiting && !open && (
        <Button variant="outline" className="h-11 self-start" onClick={() => setOpen(true)}>
          Изменить стоимость тура
        </Button>
      )}
      {!waiting && open && (
        <form onSubmit={send} noValidate className="flex flex-col gap-3">
          <Field
            id="new-price"
            label={`Новая стоимость, ${p.currency}`}
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            error={checked && parseNumberInput(price) === null && "Укажите цену больше нуля."}
          />
          <Field
            id="price-reason"
            label="Причина"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            error={checked && !reason.trim() && "Укажите причину."}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11" disabled={pending}>
              {p.admin ? "Сохранить новую стоимость" : "Отправить на согласование"}
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => setOpen(false)}>
              Отмена
            </Button>
          </div>
        </form>
      )}
      {p.requests.filter((r) => r.status !== "pending").map((r) => (
        <p key={r.id} className="text-muted-foreground">
          {ruDate(r.created_at)}: {money(Number(r.old_price))} → {money(Number(r.new_price))},{" "}
          {r.status === "approved" ? "согласовано" : `отклонено: ${r.decision_reason}`}. Причина: {r.reason}
        </p>
      ))}
      <Messages error={error} done={done} />
    </div>
  );
}

export function CurrencyForm({ id, currency, payments }: { id: string; currency: string; payments: Payment[] }) {
  const { run, pending, error } = useAction();
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState("");
  const [price, setPrice] = useState("");
  const [rates, setRates] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const live = payments.filter(isLive);
  const needRates = next !== "" && next !== "KZT";

  function save(e: React.FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (!next || parseNumberInput(price) === null) return;
    if (needRates && live.some((x) => parseNumberInput(rates[x.id] ?? "", 4) === null)) return;
    run("change_currency", {
      p_id: id,
      p_currency: next,
      p_price: parseNumberInput(price),
      p_rates: Object.fromEntries(live.map((x) => [x.id, parseNumberInput(rates[x.id] ?? "", 4) ?? 1])),
    });
  }

  if (!open) {
    return (
      <Button variant="outline" className="h-11 self-start" onClick={() => setOpen(true)}>
        Изменить валюту
      </Button>
    );
  }
  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-3 border-t pt-3">
      <div className="flex flex-col gap-2">
        <Label htmlFor="next-currency">Новая валюта</Label>
        <select id="next-currency" className={SELECT} value={next} aria-invalid={checked && !next} onChange={(e) => setNext(e.target.value)}>
          <option value="">Выберите валюту</option>
          {CURRENCIES.filter((c) => c !== currency).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <Field
        id="currency-price"
        label="Новая цена тура"
        inputMode="decimal"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        error={checked && parseNumberInput(price) === null && "Укажите цену."}
      />
      {needRates &&
        live.map((x) => (
          <Field
            key={x.id}
            id={`rate-${x.id}`}
            label={`Курс ${next} для ${money(Number(x.amount_kzt))} ₸ от ${ruDate(x.paid_on)}`}
            inputMode="decimal"
            value={rates[x.id] ?? ""}
            onChange={(e) => setRates({ ...rates, [x.id]: e.target.value })}
            error={checked && parseNumberInput(rates[x.id] ?? "", 4) === null && "Укажите курс."}
          />
        ))}
      <p className="text-muted-foreground text-sm">
        График оплаты очистится: после смены валюты внесите сроки заново.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11" disabled={pending}>
          Сохранить валюту
        </Button>
        <Button type="button" variant="outline" className="h-11" onClick={() => setOpen(false)}>
          Отмена
        </Button>
      </div>
      <Messages error={error} done={null} />
    </form>
  );
}
