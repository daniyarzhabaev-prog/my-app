"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export { SELECT } from "@/lib/ui";

type FieldProps = React.ComponentProps<typeof Input> & { label: string; error?: string | false };

export function Field({ label, error, id, type, value, className, ...props }: FieldProps) {
  // Safari рисует в пустом поле даты сегодняшнее число, будто оно уже выбрано.
  const empty = type === "date" && !value;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        className={`h-11 ${empty ? "text-muted-foreground opacity-60" : ""} ${className ?? ""}`}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
      />
      {empty && !error && <p className="text-sm text-muted-foreground">Дата пока не выбрана.</p>}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm font-bold">
          {error}
        </p>
      )}
    </div>
  );
}
