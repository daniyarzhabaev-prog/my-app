"use client";

import { Messages } from "@/app/requests/[number]/messages";
import { useAction } from "@/app/requests/[number]/use-action";
import { Button } from "@/components/ui/button";

export function AckButton({ fn, args }: { fn: string; args: Record<string, string> }) {
  const { run, pending, error } = useAction();
  return (
    <>
      <Button variant="outline" className="h-11" disabled={pending} onClick={() => run(fn, args)}>
        Понятно
      </Button>
      <Messages error={error} done={null} />
    </>
  );
}
