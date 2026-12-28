"use client";

import { useRef, useState } from "react";
import { Messages } from "@/app/requests/[number]/messages";
import { PaymentForm } from "@/app/requests/[number]/payment-form";
import { CurrencyForm, PriceBlock, ScheduleForm } from "@/app/requests/[number]/tour-forms";
import { useAction } from "@/app/requests/[number]/use-action";
import type { HistoryRow, PriceRequest, Tour } from "@/app/requests/[number]/payments";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  isLive,
  money,
  overdue,
  paymentArgs,
  paymentState,
  PAYMENT_STATUS_LABELS,
  ruDate,
  summary,
  type Payment,
  type PaymentForm as Form,
  type ScheduleRow,
} from "@/lib/payments";

type Props = {
  id: string;
  admin: boolean;
  tourist: string;
  today: string;
  tour: Tour;
  payments: Payment[];
  methods: { id: string; name: string; active: boolean }[];
  schedule: ScheduleRow[];
  prices: PriceRequest[];
  history: HistoryRow[];
};

const HISTORY_LABELS: Record<string, string> = {
  correct: "Платеж исправлен",
  cancel: "Платеж отменен",
  currency: "Изменена валюта тура",
};

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 break-words">{children}</CardContent>
    </Card>
  );
}

export function PaymentsPanel(p: Props) {
  const { run, pending, error, done } = useAction();
  // У формы нового платежа свои сообщения, иначе каждое показывается дважды.
  const add = useAction();
  // Ключ нового платежа: «Повторить» после потерянного ответа не создаст дубль.
  // Создается при первом сохранении: во время отрисовки случайные значения брать нельзя.
  const key = useRef<string | null>(null);
  const [rate, setRate] = useState<number | null>(null);
  const currency = p.tour.tour_currency;
  const price = Number(p.tour.tour_price);
  const { paid, paidKzt, rest } = summary(price, p.payments);
  const late = overdue(p.schedule, price, paid, p.today, p.tour.paid_full);
  const lastRate = [...p.payments].reverse().find((x) => x.status === "confirmed")?.rate;
  const approx = currency === "KZT" ? 1 : (rate ?? (lastRate ? Number(lastRate) : null));
  const inKzt = (n: number) => (approx && currency !== "KZT" ? ` ≈ ${money(n * approx)} ₸` : "");
  const active = p.methods.filter((m) => m.active);
  const empty: Form = {
    name: p.tourist,
    iin: "",
    date: p.today,
    kzt: "",
    rate: "",
    method: "",
  };

  return (
    <>
      <Block title="Оплата тура">
        <dl className="grid gap-1 text-sm">
          <div>
            <dt className="inline">Цена: </dt>
            <dd className="inline font-bold">
              {money(price)} {currency}
              {inKzt(price)}
            </dd>
          </div>
          <div>
            <dt className="inline">Оплачено (подтверждено): </dt>
            <dd className="inline font-bold">
              {money(paid)} {currency}
              {currency !== "KZT" && ` (${money(paidKzt)} ₸)`}
            </dd>
          </div>
          <div>
            <dt className="inline">{rest < 0 ? "Переплата: " : "Остаток: "}</dt>
            <dd className="inline font-bold">
              {money(Math.abs(rest))} {currency}
              {inKzt(Math.abs(rest))}
            </dd>
          </div>
        </dl>
        {currency !== "KZT" && (
          <p className="text-sm text-muted-foreground">
            {approx
              ? `≈ по курсу ${money(approx)} ₸ (${rate ? "из формы платежа" : "последний подтвержденный платеж"}).`
              : "Чтобы увидеть сумму в тенге, введите курс в форме платежа."}
          </p>
        )}
        <p className="font-bold">{paymentState(p.tour.paid_full, paid)}</p>
        {late > 0 && (
          <p role="status" className="font-bold text-destructive">
            Просрочено по графику: {money(late)} {currency}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {rest <= 0 && !p.tour.paid_full && (
            <Button className="h-11" disabled={pending} onClick={() => run("mark_paid_full", { p_id: p.id })}>
              Оплачено полностью
            </Button>
          )}
          {p.admin && p.tour.paid_full === "requested" && (
            <Button className="h-11" disabled={pending} onClick={() => run("confirm_paid_full", { p_id: p.id })}>
              Подтвердить полную оплату
            </Button>
          )}
          {p.admin && rest > 0 && rest < 1 && p.tour.paid_full !== "done" && (
            <Button
              variant="outline"
              className="h-auto min-h-11 whitespace-normal"
              disabled={pending}
              onClick={() => run("close_rest", { p_id: p.id })}
            >
              Закрыть остаток и отметить оплаченным
            </Button>
          )}
        </div>
        <div className="border-t pt-3 text-sm">
          <p>
            Договор с туристом:{" "}
            <b>
              {p.tour.contract_none
                ? "без договора"
                : p.tour.contract_number
                  ? `№ ${p.tour.contract_number} от ${ruDate(p.tour.contract_date ?? "")}`
                  : "номер не присвоен (продан до включения платежей)"}
            </b>
          </p>
          {!p.tour.contract_none && (
            <Button
              variant="outline"
              className="mt-2 h-11"
              disabled={pending}
              onClick={() => {
                if (confirm("Пометить «без договора»? Вернуть номер будет нельзя.")) {
                  run("set_contract_none", { p_id: p.id });
                }
              }}
            >
              Без договора
            </Button>
          )}
        </div>
        <Messages error={error} done={done} />
      </Block>

      <Block title="Платежи">
        {p.payments.length === 0 ? (
          <p>Платежей пока нет.</p>
        ) : (
          <ul className="flex flex-col">
            {p.payments.map((x) => (
              <PaymentRow key={x.id} payment={x} panel={p} />
            ))}
          </ul>
        )}
        <h3 className="border-t pt-3 font-bold">Новый платеж</h3>
        <PaymentForm
          prefix="new"
          initial={empty}
          currency={currency}
          today={p.today}
          methods={active}
          submit="Добавить платеж"
          pending={add.pending}
          onRate={setRate}
          onSave={async (form) => {
            key.current ??= crypto.randomUUID();
            const ok = await add.run(
              "add_payment",
              { p_key: key.current, p_id: p.id, ...paymentArgs(form, currency) },
              p.admin ? "Платеж добавлен и подтвержден" : "Отправлено руководителю на подтверждение",
              // Первый платеж уже сохранен: следующее нажатие это новый платеж.
              (message) => {
                if (message.includes("payment_exists")) key.current = null;
              }
            );
            if (ok) {
              key.current = null;
              setRate(null);
            }
            return ok;
          }}
        />
        <Messages error={add.error} done={add.done} />
      </Block>

      <Block title="График оплаты">
        <ScheduleForm
          id={p.id}
          currency={currency}
          saved={p.schedule}
        />
      </Block>

      <Block title="Стоимость тура">
        <PriceBlock id={p.id} admin={p.admin} price={price} currency={currency} requests={p.prices} />
        {p.admin && (
          <CurrencyForm key={currency} id={p.id} currency={currency} payments={p.payments} />
        )}
      </Block>

      {p.admin && p.history.length > 0 && (
        <Block title="История изменений">
          <ul className="flex flex-col gap-2 text-sm">
            {p.history.map((h) => (
              <li key={h.id}>
                {ruDate(h.changed_at)}: {HISTORY_LABELS[h.action] ?? h.action}.{" "}
                {h.action === "currency"
                  ? `Было: ${money(Number(h.old.price))} ${h.old.currency}`
                  : `Было: ${String(h.old.payer_name)}, ${money(Number(h.old.amount_kzt))} ₸, курс ${money(Number(h.old.rate))}`}
              </li>
            ))}
          </ul>
        </Block>
      )}
    </>
  );
}

function PaymentRow({ payment: x, panel: p }: { payment: Payment; panel: Props }) {
  const { run, pending, error } = useAction();
  const [mode, setMode] = useState<"reject" | "cancel" | "edit" | null>(null);
  const [reason, setReason] = useState("");
  const method = p.methods.find((m) => m.id === x.method_id)?.name ?? "—";
  const dead = !isLive(x);
  const currency = p.tour.tour_currency;

  return (
    <li className={`flex flex-col gap-2 border-b py-3 text-sm last:border-b-0 ${dead ? "text-muted-foreground" : ""}`}>
      <p>
        <b>
          {money(Number(x.amount_kzt))} ₸
          {currency !== "KZT" && ` = ${money(Number(x.amount_cur))} ${currency} (курс ${money(Number(x.rate))})`}
        </b>
      </p>
      <p>
        {ruDate(x.paid_on)} · {method} · {x.payer_name}, ИИН {x.payer_iin}
      </p>
      <p>
        {PAYMENT_STATUS_LABELS[x.status]}
        {x.reason ? `: ${x.reason}` : ""}
        {x.payment_fees &&
          ` · комиссия банка ${money(Number(x.payment_fees.fee_kzt))} ₸ (${money(Number(x.payment_fees.pct))}%)`}
      </p>
      {!dead && !x.receipt_at && <p className="font-bold text-destructive">Чек не пробит</p>}
      {x.receipt_at && <p>Чек пробит {ruDate(x.receipt_at)}</p>}
      <div className="flex flex-wrap gap-2">
        {!dead && !x.receipt_at && (
          <Button variant="outline" className="h-11" disabled={pending} onClick={() => run("mark_receipt", { p_payment: x.id })}>
            Чек пробит
          </Button>
        )}
        {p.admin && x.status === "pending" && (
          <>
            <Button className="h-11" disabled={pending} onClick={() => run("confirm_payment", { p_payment: x.id })}>
              Подтвердить
            </Button>
            <Button variant="outline" className="h-11" onClick={() => setMode("reject")}>
              Отклонить
            </Button>
          </>
        )}
        {p.admin && x.status === "confirmed" && (
          <>
            <Button variant="outline" className="h-11" onClick={() => setMode("edit")}>
              Исправить
            </Button>
            <Button variant="outline" className="h-11" onClick={() => setMode("cancel")}>
              Отменить платеж
            </Button>
          </>
        )}
      </div>
      {(mode === "reject" || mode === "cancel") && (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const fn = mode === "reject" ? "reject_payment" : "cancel_payment";
            if (await run(fn, { p_payment: x.id, p_reason: reason })) setMode(null);
          }}
        >
          <Input
            aria-label="Причина"
            placeholder="Причина (обязательно)"
            className="h-11"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex gap-2">
            <Button type="submit" className="h-11" disabled={pending}>
              {mode === "reject" ? "Отклонить платеж" : "Отменить платеж"}
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => setMode(null)}>
              Закрыть
            </Button>
          </div>
        </form>
      )}
      {mode === "edit" && (
        <div className="flex flex-col gap-2">
          <PaymentForm
            prefix={x.id}
            initial={{
              name: x.payer_name,
              iin: x.payer_iin,
              date: x.paid_on,
              kzt: String(x.amount_kzt),
              rate: currency === "KZT" ? "" : String(x.rate),
              method: x.method_id,
            }}
            currency={currency}
            today={p.today}
            methods={p.methods.filter((m) => m.active || m.id === x.method_id)}
            submit="Сохранить исправление"
            pending={pending}
            onSave={async (form) => {
              const ok = await run("correct_payment", { p_payment: x.id, ...paymentArgs(form, currency) });
              if (ok) setMode(null);
              return ok;
            }}
          />
          <Button variant="outline" className="h-11 self-start" onClick={() => setMode(null)}>
            Закрыть
          </Button>
        </div>
      )}
      <Messages error={error} done={null} />
    </li>
  );
}
