import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { SignOutButton } from "@/app/sign-out-button";
import { Button } from "@/components/ui/button";

export async function Header() {
  const user = await requireUser();
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xl font-bold">CRM · заявки</span>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {user.role === "admin" && (
            <Link href="/admin" className="underline">
              Админка
            </Link>
          )}
          <span>{user.email}</span>
          <SignOutButton />
        </div>
      </div>
      <nav className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href="/todo">Список дел</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/requests">{user.role === "admin" ? "Все заявки" : "Мои заявки"}</Link>
        </Button>
        <Button asChild>
          <Link href="/requests/new">+ Новая заявка</Link>
        </Button>
      </nav>
    </header>
  );
}
