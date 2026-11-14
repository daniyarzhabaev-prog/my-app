-- Урок 2: модель данных для турагента вместо тестовой таблицы tasks.

drop table if exists public.tasks;

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  starts_on date not null,
  ends_on date not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete restrict,
  -- Пользователей добавим на уроке 3, поэтому пока может быть пустым.
  owner_id uuid,
  tourist_name text not null,
  contact text not null,
  channel text not null check (channel in ('whatsapp', 'instagram')),
  request_text text not null default '',
  status text not null default 'new'
    check (status in ('new', 'replied', 'offer_sent', 'booked', 'lost')),
  reply_by timestamptz,
  created_at timestamptz not null default now()
);

create index inquiries_season_id_idx on public.inquiries (season_id);

alter table public.seasons enable row level security;
alter table public.inquiries enable row level security;

-- временно, заменить на уроке 3 (когда появится вход и owner_id)
create policy "temp anon select seasons" on public.seasons
  for select to anon using (true);
create policy "temp anon insert seasons" on public.seasons
  for insert to anon with check (true);
create policy "temp anon update seasons" on public.seasons
  for update to anon using (true) with check (true);
create policy "temp anon delete seasons" on public.seasons
  for delete to anon using (true);

-- временно, заменить на уроке 3 (когда появится вход и owner_id)
create policy "temp anon select inquiries" on public.inquiries
  for select to anon using (true);
create policy "temp anon insert inquiries" on public.inquiries
  for insert to anon with check (true);
create policy "temp anon update inquiries" on public.inquiries
  for update to anon using (true) with check (true);
create policy "temp anon delete inquiries" on public.inquiries
  for delete to anon using (true);

insert into public.seasons (name, starts_on, ends_on, is_active)
values ('Зима 2026/27', '2026-12-01', '2027-02-28', true);
