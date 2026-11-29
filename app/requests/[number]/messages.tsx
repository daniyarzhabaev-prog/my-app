export function Messages({ error, done }: { error: string | null; done: string | null }) {
  return (
    <>
      {error && (
        <div role="alert" className="rounded-lg border border-foreground px-3 py-2 text-sm">
          <p className="font-bold">Не сохранено</p>
          <p>{error}</p>
        </div>
      )}
      {done && (
        <p role="status" className="rounded-lg border border-foreground px-3 py-2 text-sm font-bold">
          {done}
        </p>
      )}
    </>
  );
}
