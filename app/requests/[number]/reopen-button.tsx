"use client";

import { Messages } from "@/app/requests/[number]/messages";
import { useAction } from "@/app/requests/[number]/use-action";
import { Button } from "@/components/ui/button";

export function ReopenButton({ id }: { id: string }) {
  const { run, pending, error } = useAction();
  return (
    <div className="flex flex-col items-start gap-3">
      <Button
        type="button"
        className="h-11"
        disabled={pending}
        onClick={() => run("reopen_inquiry", { p_id: id })}
      >
        {pending ? "Сохраняем…" : "Вернуть в работу"}
      </Button>
      <Messages error={error} done={null} />
    </div>
  );
}
