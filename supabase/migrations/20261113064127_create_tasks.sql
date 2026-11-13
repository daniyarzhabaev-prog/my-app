create table public.tasks (
  id bigint generated always as identity primary key,
  title text not null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.tasks enable row level security;

create policy "anon can read tasks" on public.tasks
  for select to anon using (true);

create policy "anon can insert tasks" on public.tasks
  for insert to anon with check (true);

create policy "anon can update tasks" on public.tasks
  for update to anon using (true) with check (true);
