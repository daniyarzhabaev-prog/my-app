import { Suspense } from "react";
import { Header } from "@/app/header";
import { Inquiries } from "@/app/inquiries";
import { PhoneBlock } from "@/app/phone-block";
import { requireUser } from "@/lib/auth";

// Доступ только после входа: сессия проверяется на сервере (и в proxy.ts).
async function Protected() {
  const user = await requireUser();
  return (
    <>
      <PhoneBlock confirmedPhone={user.phone} />
      <Inquiries />
    </>
  );
}

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 sm:p-12">
      <Suspense fallback={<p className="text-muted-foreground">Загрузка…</p>}>
        <Header />
        <Protected />
      </Suspense>
    </main>
  );
}
