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

  // true, если сохранено.
  async function run(
    fn: string,
    args: Record<string, unknown>,
    message?: string,
    onFail?: (message: string) => void
  ) {
    if (busy.current) return false;
    busy.current = true;
    setSaving(true);
    setError(null);
    setDone(null);
    try {
      const { error } = await createClient().rpc(fn, args).abortSignal(AbortSignal.timeout(15000));
      if (error) {
        onFail?.(error.message);
        const failure = actionError(error.message);
        setError(failure.text);
        if (failure.stale) startTransition(() => router.refresh());
        return false;
      }
      setDone(message ?? null);
      startTransition(() => router.refresh());
      return true;
    } catch (e) {
      setError(actionError(String(e)).text);
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return { run, pending: saving || refreshing, error, done };
}
