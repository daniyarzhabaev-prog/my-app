-- Урок 3: профили, роли и настоящие политики RLS вместо временных anon.

-- 1. Профили -----------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- 2. Автосоздание профиля при регистрации ----------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Профили для уже существующих пользователей (если они есть).
insert into public.profiles (id, email)
select id, email from auth.users
on conflict (id) do nothing;

-- 3. is_admin(): роль текущего пользователя ---------------------------------------
-- security definer, чтобы функция читала profiles в обход RLS и не зацикливалась.
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 4. Политики profiles --------------------------------------------------------------
-- Пользователь видит свой профиль, админ видит все. Изменять роли через API
-- нельзя никому (нет политик insert/update/delete): роль меняется только в SQL.
create policy "profiles: read own or admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());

-- 5. Убираем временные anon-политики ----------------------------------------------
drop policy "temp anon select seasons" on public.seasons;
drop policy "temp anon insert seasons" on public.seasons;
drop policy "temp anon update seasons" on public.seasons;
drop policy "temp anon delete seasons" on public.seasons;
drop policy "temp anon select inquiries" on public.inquiries;
drop policy "temp anon insert inquiries" on public.inquiries;
drop policy "temp anon update inquiries" on public.inquiries;
drop policy "temp anon delete inquiries" on public.inquiries;

-- 6. inquiries: владелец ставится автоматически -------------------------------------
alter table public.inquiries
  alter column owner_id set default auth.uid();

create policy "inquiries: select own or admin" on public.inquiries
  for select to authenticated
  using (owner_id = (select auth.uid()) or public.is_admin());

create policy "inquiries: insert own or admin" on public.inquiries
  for insert to authenticated
  with check (owner_id = (select auth.uid()) or public.is_admin());

create policy "inquiries: update own or admin" on public.inquiries
  for update to authenticated
  using (owner_id = (select auth.uid()) or public.is_admin())
  with check (owner_id = (select auth.uid()) or public.is_admin());

create policy "inquiries: delete own or admin" on public.inquiries
  for delete to authenticated
  using (owner_id = (select auth.uid()) or public.is_admin());

-- 7. seasons: общий справочник (у него нет owner_id) ----------------------------------
-- Читают все вошедшие пользователи, менять может только админ.
create policy "seasons: read for signed-in" on public.seasons
  for select to authenticated using (true);

create policy "seasons: admin insert" on public.seasons
  for insert to authenticated with check (public.is_admin());

create policy "seasons: admin update" on public.seasons
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "seasons: admin delete" on public.seasons
  for delete to authenticated using (public.is_admin());

-- Первого админа назначают вручную после первого входа, например:
--   update public.profiles set role = 'admin' where email = 'you@example.com';
