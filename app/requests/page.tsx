import { Suspense } from "react";
import { Header } from "@/app/header";
import { ListLoading, RequestList } from "@/app/request-list";

export default function RequestsPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-10">
      <Suspense fallback={<ListLoading />}>
        <Header />
        <RequestList view="all" />
      </Suspense>
    </main>
  );
}
