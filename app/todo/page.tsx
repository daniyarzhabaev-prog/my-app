import { Suspense } from "react";
import { Header } from "@/app/header";
import { PaymentTodo } from "@/app/payment-todo";
import { PhoneBlock } from "@/app/phone-block";
import { ListLoading, RequestList } from "@/app/request-list";
import { requireUser } from "@/lib/auth";
import { isEnabled } from "@/lib/flags";

// Блок телефона раньше был на главной; живёт под списком дел.
async function Phone() {
  const user = await requireUser();
  return <PhoneBlock confirmedPhone={user.phone} />;
}

export default function TodoPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-10">
      <Suspense fallback={<ListLoading />}>
        <Header />
        {isEnabled("payments") && <PaymentTodo />}
        <RequestList view="todo" />
        <Phone />
      </Suspense>
    </main>
  );
}
