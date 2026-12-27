SET lock_timeout = '5s';
-- Тип: АДДИТИВНАЯ. Только создаёт новую таблицу и политику, существующие таблицы не трогает.
-- Таблица backup_runs: одна строка на каждый успешный ночной бэкап (её пишет GitHub Actions
-- через прямое подключение к базе). Админка читает последнюю строку и показывает дату.
-- Откат: drop table public.backup_runs; (только если на неё ещё нет кода).
create table public.backup_runs (
  id bigint generated always as identity primary key,
  finished_at timestamptz not null default now(),
  file_name text not null,
  size_bytes bigint not null check (size_bytes > 0)
);

alter table public.backup_runs enable row level security;

-- Читать может только админ. Писать через API никто не может: политик на insert/update нет.
create policy "Админ читает историю копий"
  on public.backup_runs for select
  to authenticated
  using (public.is_admin());

grant select on public.backup_runs to authenticated;
