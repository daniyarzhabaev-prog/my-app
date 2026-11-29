"use client";

import { Messages } from "@/app/requests/[number]/messages";
import { useAction } from "@/app/requests/[number]/use-action";
import { Button } from "@/components/ui/button";

export function TakeButton({ id }: { id: string }) {
  const { run, pending, error } = useAction();
  return (
    <div className="flex flex-col items-start gap-3">
      <Button
        type="button"
        className="h-11"
        disabled={pending}
        onClick={() => run("take_inquiry", { p_id: id })}
      >
        {pending ? "Сохраняем…" : "Взять в работу"}
      </Button>
      <Messages error={error} done={null} />
    </div>
  );
}
