-- Путь заявки, шаг 3: переходы между статусами только через функции базы.
-- Таблица переходов: docs/plan-key-feature.md.

-- Попытки связаться. attempt_no от 1 до 3 и два уникальных индекса держат правила
-- «не больше трёх за круг» и «не больше одной в день».
create table public.contact_attempts (
  inquiry_id uuid not null references public.inquiries (id) on delete cascade,
  round integer not null,
  attempt_no integer not null check (attempt_no between 1 and 3),
  attempt_date date not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (inquiry_id, round, attempt_no)
);

create unique index contact_attempts_one_per_day_idx
  on public.contact_attempts (inquiry_id, round, attempt_date);

alter table public.contact_attempts enable row level security;
revoke all on public.contact_attempts from anon, authenticated;
grant select on public.contact_attempts to authenticated;

create policy "contact_attempts: admin or owner" on public.contact_attempts
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.inquiries i
      where i.id = inquiry_id and i.owner_id = (select auth.uid())
    )
  );

-- Берёт строку под блокировку и проверяет, что это руководитель или ответственный.
create function public.lock_inquiry(p_id uuid)
returns public.inquiries
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.inquiries;
begin
  select * into q from public.inquiries where id = p_id for update;
  if not found or not (public.is_admin() or q.owner_id is not distinct from (select auth.uid())) then
    raise exception 'no_access';
  end if;
  return q;
end;
$$;

-- Создать (обе роли). Повтор с тем же ключом возвращает уже созданную заявку.
create function public.create_inquiry(
  p_key uuid, p_name text, p_phone text, p_request text default '', p_owner uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'no_access'; end if;
  if p_key is null or coalesce(trim(p_phone), '') = '' then raise exception 'phone_required'; end if;
  if p_owner is not null then
    if not public.is_admin() then raise exception 'no_access'; end if;
    if not exists (select 1 from public.profiles where id = p_owner and role = 'user') then
      raise exception 'not_a_manager';
    end if;
  end if;

  insert into public.inquiries (season_id, tourist_name, contact, channel, request_text, owner_id, create_key)
  select s.id, coalesce(nullif(trim(p_name), ''), 'Новый клиент'), trim(p_phone), 'whatsapp',
         coalesce(trim(p_request), ''), p_owner, p_key
  from public.seasons s where s.is_active
  on conflict (create_key) do nothing
  returning id into new_id;

  if new_id is null then
    select id into new_id from public.inquiries where create_key = p_key;
  end if;
  if new_id is null then raise exception 'no_active_season'; end if;
  return new_id;
end;
$$;

-- Назначить или переназначить (только руководитель). Статус не меняется.
create function public.assign_inquiry(p_id uuid, p_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.inquiries;
begin
  if not public.is_admin() then raise exception 'no_access'; end if;
  q := public.lock_inquiry(p_id);
  if q.status not in ('new', 'work') then raise exception 'wrong_status'; end if;
  if not exists (select 1 from public.profiles where id = p_owner and role = 'user') then
    raise exception 'not_a_manager';
  end if;
  update public.inquiries set owner_id = p_owner where id = p_id;
end;
$$;

-- Взять в работу: только назначенный менеджер и только из new, поэтому один раз.
create function public.take_inquiry(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.inquiries set status = 'work', taken_at = now()
  where id = p_id and status = 'new' and owner_id = (select auth.uid());
  if not found then raise exception 'cannot_take'; end if;
end;
$$;

create function public.save_substatus(
  p_id uuid, p_substatus text, p_next timestamptz, p_desired text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.inquiries := public.lock_inquiry(p_id);
begin
  if q.status <> 'work' then raise exception 'wrong_status'; end if;
  if p_substatus is null then raise exception 'substatus_required'; end if;
  if p_next is null then raise exception 'next_date_required'; end if;
  if p_substatus = 'early_booking' and coalesce(trim(p_desired), '') = '' then
    raise exception 'desired_dates_required';
  end if;
  update public.inquiries
  set substatus = p_substatus, next_reminder_at = p_next, desired_dates = nullif(trim(p_desired), '')
  where id = p_id;
end;
$$;

-- «Не ответил». День считается по времени Алматы.
create function public.add_attempt(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.inquiries := public.lock_inquiry(p_id);
  today date := (now() at time zone 'Asia/Almaty')::date;
  done integer;
begin
  if q.status <> 'work' then raise exception 'wrong_status'; end if;
  select count(*) into done from public.contact_attempts
  where inquiry_id = p_id and round = q.attempt_round;
  if done >= 3 then raise exception 'attempts_limit'; end if;
  if exists (
    select 1 from public.contact_attempts
    where inquiry_id = p_id and round = q.attempt_round and attempt_date = today
  ) then
    raise exception 'attempt_today';
  end if;
  insert into public.contact_attempts (inquiry_id, round, attempt_no, attempt_date, created_by)
  values (p_id, q.attempt_round, done + 1, today, (select auth.uid()));
  return done + 1;
end;
$$;

create function public.sell_inquiry(p_id uuid, p_departure date, p_currency text, p_price numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.inquiries := public.lock_inquiry(p_id);
begin
  if q.status <> 'work' then raise exception 'wrong_status'; end if;
  if p_departure is null or p_currency is null or p_price is null then
    raise exception 'sale_fields_required';
  end if;
  update public.inquiries
  set status = 'sold', departure_date = p_departure, tour_currency = p_currency, tour_price = p_price,
      substatus = null, next_reminder_at = null
  where id = p_id;
end;
$$;

create function public.refuse_inquiry(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.inquiries := public.lock_inquiry(p_id);
begin
  if q.status <> 'work' then raise exception 'wrong_status'; end if;
  if p_reason is null then raise exception 'reason_required'; end if;
  if p_reason = 'no_response' and (
    select count(*) from public.contact_attempts
    where inquiry_id = p_id and round = q.attempt_round
  ) < 3 then
    raise exception 'three_attempts_required';
  end if;
  update public.inquiries
  set status = 'refused', refusal_reason = p_reason, substatus = null, next_reminder_at = null
  where id = p_id;
end;
$$;

-- Вернуть из отказа: новый круг, попытки считаются заново.
create function public.reopen_inquiry(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.inquiries := public.lock_inquiry(p_id);
begin
  if q.status <> 'refused' then raise exception 'wrong_status'; end if;
  update public.inquiries
  set status = 'work', refusal_reason = null, attempt_round = attempt_round + 1
  where id = p_id;
end;
$$;

-- Права на функции: lock_inquiry внутренняя, остальные только для вошедших.
revoke execute on function
  public.lock_inquiry(uuid),
  public.create_inquiry(uuid, text, text, text, uuid),
  public.assign_inquiry(uuid, uuid),
  public.take_inquiry(uuid),
  public.save_substatus(uuid, text, timestamptz, text),
  public.add_attempt(uuid),
  public.sell_inquiry(uuid, date, text, numeric),
  public.refuse_inquiry(uuid, text),
  public.reopen_inquiry(uuid)
from public, anon, authenticated;

grant execute on function
  public.create_inquiry(uuid, text, text, text, uuid),
  public.assign_inquiry(uuid, uuid),
  public.take_inquiry(uuid),
  public.save_substatus(uuid, text, timestamptz, text),
  public.add_attempt(uuid),
  public.sell_inquiry(uuid, date, text, numeric),
  public.refuse_inquiry(uuid, text),
  public.reopen_inquiry(uuid)
to authenticated;

-- Прямого изменения заявок больше нет ни у кого.
drop policy "inquiries: admin update" on public.inquiries;
