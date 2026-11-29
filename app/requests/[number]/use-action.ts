"use client";

import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { actionError } from "@/lib/request-card";
import { createClient } from "@/lib/supabase/client";

// Вызывает функцию базы и перечитывает страницу.
export function useAction() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [refreshing, startTransition] = useTransition();
  // ref, а не state: второй клик приходит раньше, чем кнопка станет неактивной.
  const busy = useRef(false);

  // Next.js не размонтирует страницу при уходе, поэтому старые сообщения убираем сами.
  useLayoutEffect(
    () => () => {
      setError(null);
      setDone(null);
    },
    []
  );

  async function run(fn: string, args: Record<string, string | null>, message?: string) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    setDone(null);
    try {
      const { error } = await createClient().rpc(fn, args).abortSignal(AbortSignal.timeout(15000));
      if (error) {
        const failure = actionError(error.message);
        setError(failure.text);
        if (failure.stale) startTransition(() => router.refresh());
        return;
      }
      setDone(message ?? null);
      startTransition(() => router.refresh());
    } catch (e) {
      setError(actionError(String(e)).text);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return { run, pending: saving || refreshing, error, done };
}
