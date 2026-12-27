"use client";

import { useState } from "react";
import { Messages } from "@/app/requests/[number]/messages";
import { useAction } from "@/app/requests/[number]/use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  missingFields,
  missingSaleFields,
  refusalOptions,
  saleArgs,
  substatusArgs,
  type SaleForm,
  type StatusForm,
} from "@/lib/request-card";
import { SUBSTATUS_LABELS } from "@/lib/requests";

type Props = { id: string; saved: StatusForm; attempts: number; tenge?: boolean };

const SELECT =
  "h-11 w-full rounded-lg border border-input bg-background px-2.5 text-base aria-invalid:border-destructive md:text-sm";

type Outcome = "work" | "sold" | "refused";

// Safari рисует в пустом поле даты сегодняшнее число, будто оно уже выбрано.
const dateClass = (value: string) => (value ? "h-11" : "h-11 text-muted-foreground opacity-60");

function EmptyDate({ children }: { children: string }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function FieldError({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} role="alert" className="text-sm font-bold">
      {children}
    </p>
  );
}

export function StatusBlock({ id, saved, attempts, tenge }: Props) {
  const { run, pending, error, done } = useAction();
  const [form, setForm] = useState(saved);
  // Незаполненное подсвечиваем только после нажатия «Сохранить статус».
  const [checked, setChecked] = useState(false);
  const missing = missingFields(form);
  const show = {
    substatus: checked && missing.substatus,
    next: checked && missing.next,
    desired: checked && missing.desired,
  };

  const set = (patch: Partial<StatusForm>) => setForm((f) => ({ ...f, ...patch }));

  const [outcome, setOutcome] = useState<Outcome>("work");
  const [sale, setSale] = useState<SaleForm>({ departure: "", currency: "", price: "" });
  const [reason, setReason] = useState("");
  const setSold = (patch: Partial<SaleForm>) => setSale((f) => ({ ...f, ...patch }));
  const missingSale = missingSaleFields(sale);
  const showSale = {
    departure: checked && missingSale.departure,
    currency: checked && missingSale.currency,
    price: checked && missingSale.price,
  };
  const showReason = checked && !reason;

  function save(e: React.FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (outcome === "sold") {
      if (missingSale.departure || missingSale.currency || missingSale.price) return;
      run("sell_inquiry", saleArgs(id, sale));
      return;
    }
    if (outcome === "refused") {
      if (reason) run("refuse_inquiry", { p_id: id, p_reason: reason });
      return;
    }
    if (missing.substatus || missing.next || missing.desired) return;
    run("save_substatus", substatusArgs(id, form), "Сохранено");
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="outcome">Статус</Label>
            <select
              id="outcome"
              className={SELECT}
              value={outcome}
              onChange={(e) => {
                setOutcome(e.target.value as Outcome);
                setChecked(false);
              }}
            >
              <option value="work">В работе</option>
              <option value="sold">Продан</option>
              <option value="refused">Отказ</option>
            </select>
          </div>
          {outcome === "work" && (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="substatus">Подстатус (обязательно)</Label>
                <select
                  id="substatus"
                  className={SELECT}
                  aria-invalid={show.substatus}
                  aria-describedby={show.substatus ? "substatus-error" : undefined}
                  value={form.substatus}
                  onChange={(e) => set({ substatus: e.target.value })}
                >
                  <option value="">Выберите подстатус</option>
                  {Object.entries(SUBSTATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                {show.substatus && <FieldError id="substatus-error">Выберите подстатус.</FieldError>}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="next">Следующее напоминание, время Алматы (обязательно)</Label>
                <Input
                  id="next"
                  type="datetime-local"
                  className={dateClass(form.next)}
                  aria-invalid={show.next}
                  aria-describedby={show.next ? "next-error" : undefined}
                  value={form.next}
                  onChange={(e) => set({ next: e.target.value })}
                />
                {!form.next && !show.next && <EmptyDate>Дата пока не выбрана.</EmptyDate>}
                {show.next && <FieldError id="next-error">Укажите дату и время.</FieldError>}
              </div>
              {form.substatus === "early_booking" && (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="desired">Желаемые даты поездки (обязательно)</Label>
                  <Input
                    id="desired"
                    className="h-11"
                    aria-invalid={show.desired}
                    aria-describedby={show.desired ? "desired-error" : undefined}
                    value={form.desired}
                    onChange={(e) => set({ desired: e.target.value })}
                  />
                  {show.desired && <FieldError id="desired-error">Укажите желаемые даты.</FieldError>}
                </div>
              )}
            </>
          )}
          {outcome === "sold" && (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="departure">Дата вылета (обязательно)</Label>
                <Input
                  id="departure"
                  type="date"
                  className={dateClass(sale.departure)}
                  aria-invalid={showSale.departure}
                  aria-describedby={showSale.departure ? "departure-error" : undefined}
                  value={sale.departure}
                  onChange={(e) => setSold({ departure: e.target.value })}
                />
                {!sale.departure && !showSale.departure && (
                  <EmptyDate>Дата пока не выбрана.</EmptyDate>
                )}
                {showSale.departure && <FieldError id="departure-error">Укажите дату вылета.</FieldError>}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="currency">Валюта тура (обязательно)</Label>
                <select
                  id="currency"
                  className={SELECT}
                  aria-invalid={showSale.currency}
                  aria-describedby={showSale.currency ? "currency-error" : undefined}
                  value={sale.currency}
                  onChange={(e) => setSold({ currency: e.target.value })}
                >
                  <option value="">Выберите валюту</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  {tenge && <option value="KZT">KZT (тенге)</option>}
                </select>
                {showSale.currency && <FieldError id="currency-error">Выберите валюту.</FieldError>}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="price">Цена тура (обязательно)</Label>
                <Input
                  id="price"
                  inputMode="decimal"
                  className="h-11"
                  aria-invalid={showSale.price}
                  aria-describedby={showSale.price ? "price-error" : undefined}
                  value={sale.price}
                  onChange={(e) => setSold({ price: e.target.value })}
                />
                {showSale.price && (
                  <FieldError id="price-error">Укажите цену числом больше нуля.</FieldError>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Проверьте перед сохранением: из «Продан» вернуть заявку нельзя.
              </p>
            </>
          )}
          {outcome === "refused" && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="reason">Причина отказа (обязательно)</Label>
              <select
                id="reason"
                className={SELECT}
                aria-invalid={showReason}
                aria-describedby={showReason ? "reason-error" : undefined}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              >
                <option value="">Выберите причину</option>
                {refusalOptions(attempts).map((o) => (
                  <option key={o.value} value={o.value} disabled={o.disabled}>
                    {o.label}
                  </option>
                ))}
              </select>
              {showReason && <FieldError id="reason-error">Выберите причину отказа.</FieldError>}
            </div>
          )}
        </fieldset>
        <Button type="submit" className="h-11 self-start" disabled={pending}>
          {pending ? "Сохраняем…" : "Сохранить статус"}
        </Button>
      </form>

      <div className="flex flex-col items-start gap-2 border-t pt-4">
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 whitespace-normal"
          disabled={pending}
          onClick={() => run("add_attempt", { p_id: id }, "Попытка отмечена")}
        >
          Не ответил: попыток {attempts} из 3
        </Button>
        <p className="text-sm text-muted-foreground">
          Не больше одной попытки в день. Подстатус от этой кнопки не меняется.
        </p>
      </div>

      <Messages error={error} done={done} />
    </div>
  );
}
