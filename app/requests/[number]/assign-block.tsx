"use client";

import { Messages } from "@/app/requests/[number]/messages";
import { useAction } from "@/app/requests/[number]/use-action";
import { Button } from "@/components/ui/button";

type Props = { id: string; managers: { id: string; label: string }[] };

// managers: все, кроме нынешнего ответственного.
export function AssignBlock({ id, managers }: Props) {
  const { run, pending, error, done } = useAction();
  return (
    <div className="flex flex-col gap-3">
      {managers.length === 0 ? (
        <p>Других менеджеров нет.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {managers.map((m) => (
            <Button
              key={m.id}
              type="button"
              variant="outline"
              className="h-auto min-h-11 max-w-full break-all whitespace-normal"
              disabled={pending}
              onClick={() =>
                run(
                  "assign_inquiry",
                  { p_id: id, p_owner: m.id },
                  `Назначено: ${m.label}. Статус не изменился.`
                )
              }
            >
              {m.label}
            </Button>
          ))}
        </div>
      )}
      <Messages error={error} done={done} />
    </div>
  );
}
