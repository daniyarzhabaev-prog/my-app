import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { SignOutButton } from "@/app/sign-out-button";

export async function Header() {
  const user = await requireUser();
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">Запросы туристов</h1>
      <div className="flex items-center gap-3 text-sm">
        {user.role === "admin" && (
          <Link href="/admin" className="underline">
            Админка
          </Link>
        )}
        <span>{user.email}</span>
        <SignOutButton />
      </div>
    </header>
  );
}
