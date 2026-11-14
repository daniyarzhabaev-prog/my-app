"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const PHONE_RE = /^\+77\d{9}$/;

// Телефон добавляется к ТЕКУЩЕМУ аккаунту: код выдаёт и проверяет Supabase,
// доставляет его наш хук /api/hooks/send-sms.
export function PhoneBlock({ confirmedPhone }: { confirmedPhone: string | null }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [confirmed, setConfirmed] = useState<string | null>(confirmedPhone);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const value = phone.trim();
    if (!PHONE_RE.test(value)) {
      return setError("Введите номер в формате +77XXXXXXXXX.");
    }
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ phone: value });
    setBusy(false);
    if (error) return setError("Не удалось отправить код. Проверьте номер и попробуйте позже.");
    setCodeSent(true);
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const token = code.trim();
    if (!/^\d{4,8}$/.test(token)) return setError("Введите код из SMS.");
    setBusy(true);
    const { error } = await createClient().auth.verifyOtp({
      phone: phone.trim(),
      token,
      type: "phone_change",
    });
    setBusy(false);
    if (error) return setError("Неверный или просроченный код. Запросите новый.");
    setConfirmed(phone.trim());
    setCodeSent(false);
    setCode("");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Телефон</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error && (
          <p className="rounded-lg border border-foreground px-3 py-2 text-sm font-bold">
            Ошибка: {error}
          </p>
        )}

        {confirmed ? (
          <p className="text-sm">
            {confirmed} <span className="font-bold">подтверждён</span>
          </p>
        ) : !codeSent ? (
          <form onSubmit={sendCode} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-2">
              <Label htmlFor="phone">Номер телефона</Label>
              <Input
                id="phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+77XXXXXXXXX"
                required
              />
            </div>
            <Button type="submit" disabled={busy}>
              Получить код
            </Button>
          </form>
        ) : (
          <form onSubmit={confirm} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-2">
              <Label htmlFor="phone-code">Код из SMS для {phone.trim()}</Label>
              <Input
                id="phone-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
            </div>
            <Button type="submit" disabled={busy}>
              Подтвердить
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCodeSent(false);
                setCode("");
                setError(null);
              }}
            >
              Изменить номер
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
