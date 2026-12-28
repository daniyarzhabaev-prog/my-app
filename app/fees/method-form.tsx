"use client";

import { useState } from "react";
import { Messages } from "@/app/requests/[number]/messages";
import { useAction } from "@/app/requests/[number]/use-action";
import { Field } from "@/components/form-bits";
import { Button } from "@/components/ui/button";

export type Method = { id: string; name: string; bank: string; active: boolean; pct: number };

export function MethodForm({ method }: { method?: Method }) {
  const { run, pending, error, done } = useAction();
  const blank = { name: "", bank: "", pct: "", active: true };
  const [form, setForm] = useState(method ? { ...method, pct: String(method.pct) } : blank);
  const id = method?.id ?? "new";
  const set = (patch: Partial<typeof blank>) => setForm((f) => ({ ...f, ...patch }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const pct = form.pct.trim().replace(",", ".");
    const ok = await run(
      "save_payment_method",
      {
        p_method: method?.id ?? null,
        p_name: form.name,
        p_bank: form.bank,
        p_pct: /^\d{1,2}(\.\d{1,2})?$/.test(pct) ? Number(pct) : null,
        p_active: form.active,
      },
      "Сохранено"
    );
    if (ok && !method) setForm(blank);
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-3 border-b pb-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id={`name-${id}`} label="Способ оплаты" value={form.name} onChange={(e) => set({ name: e.target.value })} />
        <Field id={`bank-${id}`} label="Банк" value={form.bank} onChange={(e) => set({ bank: e.target.value })} />
        <Field id={`pct-${id}`} label="Комиссия, %" inputMode="decimal" value={form.pct} onChange={(e) => set({ pct: e.target.value })} />
      </div>
      {method && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-5" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />
          Показывать при оплате
        </label>
      )}
      <Button type="submit" variant={method ? "outline" : "default"} className="h-11 self-start" disabled={pending}>
        {method ? "Сохранить" : "Добавить способ"}
      </Button>
      <Messages error={error} done={done} />
    </form>
  );
}
