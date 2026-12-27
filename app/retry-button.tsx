"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

// Заново запрашивает данные страницы на сервере.
export function RetryButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button type="button" className="h-11" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
      {pending ? "Загружаем…" : "Повторить"}
    </Button>
  );
}
