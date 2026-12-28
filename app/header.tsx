import Link from "next/link";
import { Plane } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { SignOutButton } from "@/app/sign-out-button";
import { isEnabled } from "@/lib/flags";
import { Button } from "@/components/ui/button";

export async function Header() {
  const user = await requireUser();
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 sea:rounded-xl sea:bg-tint sea:px-4 sea:py-3 sea:text-tint-foreground">
        <span className="flex items-center gap-2 text-xl font-bold">
          <Plane aria-hidden="true" className="hidden size-6 sea:block" />
          CRM · заявки
        </span>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {user.role === "admin" && (
            <Link href="/admin" className="inline-flex min-h-11 items-center underline">
              Админка
            </Link>
          )}
          <span>{user.email}</span>
          <SignOutButton />
        </div>
      </div>
      <nav className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="h-11">
          <Link href="/todo">Список дел</Link>
        </Button>
        <Button asChild variant="outline" className="h-11">
          <Link href="/requests">{user.role === "admin" ? "Все заявки" : "Мои заявки"}</Link>
        </Button>
        {user.role === "admin" && isEnabled("payments") && (
          <>
            <Button asChild variant="outline" className="h-11">
              <Link href="/payments">Оплаты</Link>
            </Button>
            <Button asChild variant="outline" className="h-11">
              <Link href="/fees">Комиссии банка</Link>
            </Button>
          </>
        )}
        <Button asChild className="h-11">
          <Link href="/requests/new">+ Новая заявка</Link>
        </Button>
      </nav>
    </header>
  );
}
