"use client";

import { useState } from "react";
import { Messages } from "@/app/requests/[number]/messages";
import { useAction } from "@/app/requests/[number]/use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { missingFields, substatusArgs, type StatusForm } from "@/lib/request-card";
import { SUBSTATUS_LABELS } from "@/lib/requests";

type Props = { id: string; saved: StatusForm; attempts: number };

function FieldError({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} role="alert" className="text-sm font-bold">
      {children}
    </p>
  );
}

export function StatusBlock({ id, saved, attempts }: Props) {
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

  function save(e: React.FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (missing.substatus || missing.next || missing.desired) return;
    run("save_substatus", substatusArgs(id, form), "Сохранено");
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="substatus">Подстатус (обязательно)</Label>
            <select
              id="substatus"
              className="h-11 w-full rounded-lg border border-input bg-background px-2.5 text-base aria-invalid:border-destructive md:text-sm"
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
              className="h-11"
              aria-invalid={show.next}
              aria-describedby={show.next ? "next-error" : undefined}
              value={form.next}
              onChange={(e) => set({ next: e.target.value })}
            />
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
