"use client";

import { useState } from "react";
import { Plane } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NEXT_COOKIE, NEXT_MAX_AGE, safePath } from "@/lib/next-path";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Вызывается перед входом: запоминает адрес из ?next= (или стирает старый).
  function redirectTo() {
    const next = safePath(new URLSearchParams(window.location.search).get("next"));
    document.cookie = `${NEXT_COOKIE}=${encodeURIComponent(next ?? "")}; Path=/; SameSite=Lax; Max-Age=${next ? NEXT_MAX_AGE : 0}`;
    return `${window.location.origin}/auth/callback`;
  }

  async function google() {
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirectTo() },
    });
    if (error) setError(error.message);
  }

  async function magicLink(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo() },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setMessage("Ссылка для входа отправлена на почту. Откройте её в этом же браузере.");
  }

  return (
    <main className="mx-auto w-full max-w-sm p-6 sm:pt-24">
      <div aria-hidden="true" className="mb-4 hidden justify-center rounded-xl bg-tint py-6 text-tint-foreground sea:flex">
        <Plane className="size-10" />
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Вход</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {error && (
            <p className="rounded-lg border border-foreground px-3 py-2 text-sm font-bold">
              Ошибка: {error}
            </p>
          )}
          {message && <p className="text-sm">{message}</p>}
          <Button type="button" className="h-11" onClick={google}>
            Войти через Google
          </Button>
          <form onSubmit={magicLink} className="flex flex-col gap-3">
            <Label htmlFor="email">Или по email</Label>
            <Input
              id="email"
              className="h-11"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
            <Button type="submit" variant="outline" className="h-11" disabled={busy}>
              Получить ссылку для входа
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
