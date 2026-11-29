import { Suspense } from "react";
import { Header } from "@/app/header";
import { ListLoading, RequestList } from "@/app/request-list";

// Сюда попадает менеджер после «Сохранить»: самой заявки в его списке ещё нет.
async function SentNotice({ searchParams }: Pick<PageProps<"/requests">, "searchParams">) {
  const { sent } = await searchParams;
  if (!sent) return null;
  return (
    <p role="status" className="rounded-lg border border-foreground px-3 py-2 text-sm font-bold">
      Сохранено. Заявка ушла руководителю.
    </p>
  );
}

export default function RequestsPage({ searchParams }: PageProps<"/requests">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-10">
      <Suspense fallback={<ListLoading />}>
        <Header />
        <SentNotice searchParams={searchParams} />
        <RequestList view="all" />
      </Suspense>
    </main>
  );
}
