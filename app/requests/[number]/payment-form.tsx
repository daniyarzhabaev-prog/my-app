"use client";

import { useState } from "react";
import { Field, SELECT } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  inCurrency,
  missingPayment,
  money,
  parseNumberInput,
  type PaymentForm as Form,
} from "@/lib/payments";

type Props = {
  prefix: string;
  initial: Form;
  currency: string;
  today: string;
  methods: { id: string; name: string }[];
  submit: string;
  pending: boolean;
  onSave: (form: Form) => Promise<boolean>;
  // Курс из формы нужен для ориентировочного остатка в тенге.
  onRate?: (rate: number | null) => void;
};

// Одна форма для нового платежа и для исправления.
export function PaymentForm(p: Props) {
  const [form, setForm] = useState(p.initial);
  const [checked, setChecked] = useState(false);
  const missing = missingPayment(form, p.currency, p.today);
  const kzt = parseNumberInput(form.kzt);
  const cur = kzt && inCurrency(p.currency, kzt, parseNumberInput(form.rate, 4));
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const id = (name: string) => `${p.prefix}-${name}`;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (Object.values(missing).some(Boolean)) return;
    if (await p.onSave(form)) {
      setChecked(false);
      setForm(p.initial);
    }
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-3">
      <fieldset disabled={p.pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field
          id={id("name")}
          label="Плательщик"
          value={form.name}
          onChange={(e) => set({ name: e.target.value })}
          error={checked && missing.name && "Укажите плательщика."}
        />
        <Field
          id={id("iin")}
          label="ИИН плательщика"
          inputMode="numeric"
          maxLength={12}
          value={form.iin}
          onChange={(e) => set({ iin: e.target.value.replace(/\D/g, "") })}
          error={checked && missing.iin && "ИИН: ровно 12 цифр."}
        />
        <Field
          id={id("date")}
          label="Дата оплаты"
          type="date"
          max={p.today}
          value={form.date}
          onChange={(e) => set({ date: e.target.value })}
          error={checked && missing.date && "Укажите дату не позже сегодняшней."}
        />
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor={id("method")}>Способ оплаты</Label>
          <select
            id={id("method")}
            className={SELECT}
            aria-invalid={checked && missing.method}
            value={form.method}
            onChange={(e) => set({ method: e.target.value })}
          >
            <option value="">Выберите способ</option>
            {p.methods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          {checked && missing.method && (
            <p role="alert" className="text-sm font-bold">
              Выберите способ оплаты.
            </p>
          )}
        </div>
        <Field
          id={id("kzt")}
          label="Сумма, ₸"
          inputMode="decimal"
          value={form.kzt}
          onChange={(e) => set({ kzt: e.target.value })}
          error={checked && missing.kzt && "Укажите сумму больше нуля."}
        />
        {p.currency !== "KZT" && (
          <Field
            id={id("rate")}
            label={`Курс ${p.currency} с сайта туроператора, ₸`}
            inputMode="decimal"
            value={form.rate}
            onChange={(e) => {
              set({ rate: e.target.value });
              p.onRate?.(parseNumberInput(e.target.value, 4));
            }}
            error={checked && missing.rate && "Укажите курс больше нуля."}
          />
        )}
      </fieldset>
      {cur !== null && p.currency !== "KZT" && (
        <p className="text-sm">
          В счет тура: <b>{money(cur)} {p.currency}</b>
        </p>
      )}
      <Button type="submit" className="h-11 self-start" disabled={p.pending}>
        {p.pending ? "Сохраняем…" : p.submit}
      </Button>
    </form>
  );
}
