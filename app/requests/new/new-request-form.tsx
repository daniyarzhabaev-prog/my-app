"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  attemptFor,
  parsePhone,
  saveErrorText,
  type Attempt,
  type NewRequest,
} from "@/lib/new-request";
import { createClient } from "@/lib/supabase/client";

export type Manager = { id: string; label: string };

type Props = { isAdmin: boolean; managers: Manager[] };

export function NewRequestForm({ isAdmin, managers }: Props) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [owner, setOwner] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // ref, а не state: второй клик приходит раньше, чем кнопка станет неактивной.
  const busy = useRef(false);
  const attempt = useRef<Attempt | null>(null);

  // Next.js не размонтирует страницу при уходе, поэтому форму очищаем сами:
  // следующая заявка не должна получить старые поля и старый ключ.
  function reset() {
    setPhone("");
    setName("");
    setQuery("");
    setOwner(null);
    setPhoneError(false);
    setSaveError(null);
    attempt.current = null;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current) return;
    const parsed = parsePhone(phone);
    setPhoneError(!parsed);
    if (!parsed) return;

    busy.current = true;
    setSaving(true);
    setSaveError(null);
    const request: NewRequest = {
      p_name: name.trim(),
      p_phone: parsed,
      p_request: query.trim(),
      p_owner: owner,
    };
    attempt.current = attemptFor(attempt.current, request, () => crypto.randomUUID());

    try {
      const supabase = createClient();
      const created = await supabase
        .rpc("create_inquiry", { p_key: attempt.current.key, ...request })
        .abortSignal(AbortSignal.timeout(15000));
      if (created.error) {
        setSaveError(saveErrorText(created.error.message));
        return;
      }

      // Менеджер свою заявку без ответственного не видит, поэтому ведём его в список.
      let target = "/requests?sent=1";
      if (isAdmin) {
        const { data } = await supabase
          .from("inquiries")
          .select("number")
          .eq("id", created.data)
          .single();
        // Заявка уже сохранена: если номер не пришёл, это не ошибка сохранения.
        target = data ? `/requests/${data.number}` : "/requests";
      }
      reset();
      router.push(target);
    } catch (error) {
      setSaveError(saveErrorText(String(error)));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const choices: { id: string | null; label: string }[] = [
    { id: null, label: "Назначить позже" },
    ...managers,
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <h1>Новая заявка</h1>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} noValidate className="flex flex-col gap-4">
          <fieldset disabled={saving} className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="phone">Телефон (обязательно)</Label>
              <Input
                id="phone"
                type="tel"
                inputMode="tel"
                className="h-11"
                placeholder="+7 777 123 45 67"
                required
                aria-invalid={phoneError}
                aria-describedby={phoneError ? "phone-error" : undefined}
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setPhoneError(false);
                }}
              />
              {phoneError && (
                <p id="phone-error" role="alert" className="text-sm font-bold">
                  Введите телефон: 11 цифр.
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">Имя</Label>
              <Input id="name" className="h-11" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="query">Запрос из WhatsApp</Label>
              <Textarea id="query" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            {isAdmin && (
              <div role="group" aria-labelledby="owner-label" className="flex flex-col gap-2">
                <span id="owner-label" className="text-sm font-medium">
                  Менеджер
                </span>
                <div className="flex flex-wrap gap-2">
                  {choices.map((c) => (
                    <Button
                      key={c.id ?? "none"}
                      type="button"
                      className="h-auto min-h-11 max-w-full break-all whitespace-normal"
                      variant={owner === c.id ? "default" : "outline"}
                      aria-pressed={owner === c.id}
                      onClick={() => setOwner(c.id)}
                    >
                      {c.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </fieldset>

          {saveError && (
            <div role="alert" className="rounded-lg border border-foreground px-3 py-2 text-sm">
              <p className="font-bold">Не сохранено</p>
              <p>{saveError}</p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11" disabled={saving}>
              {saving ? "Сохраняем…" : saveError ? "Повторить" : "Сохранить"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={saving}
              onClick={() => {
                reset();
                router.push("/todo");
              }}
            >
              Отмена
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
