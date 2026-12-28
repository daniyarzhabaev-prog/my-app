SET lock_timeout = '5s';
-- Тип: АДДИТИВНАЯ. Новые таблицы, колонки и функции; существующие строки не меняются.
-- Одно исключение по форме: ограничение валюты снимается и ставится заново шире (добавлен KZT).
-- Откат: drop новых функций, триггера, таблиц и колонок; вернуть check (tour_currency in ('USD','EUR')),
-- пока в базе нет туров в тенге.
-- Этап 1: платежи туриста.

-- 1. Заявка: валюта, договор с туристом, отметка полной оплаты -----------------
alter table public.inquiries drop constraint inquiries_tour_currency_check;
alter table public.inquiries
  add constraint inquiries_tour_currency_check check (tour_currency in ('USD', 'EUR', 'KZT'));

alter table public.inquiries
  add column contract_number text,
  add column contract_date date,
  add column contract_none boolean not null default false,
  add column paid_full text check (paid_full in ('requested', 'done')),
  -- Остаток, с которым тур признан оплаченным полностью (обычно 0).
  add column paid_full_rest numeric(12, 2) not null default 0;

create unique index inquiries_contract_number_idx on public.inquiries (contract_number);

-- Новые колонки заполняет только база. Без этого менеджер прямым запросом занял бы
-- чужой номер договора или создал заявку, уже «оплаченную полностью».
drop policy "inquiries: insert new" on public.inquiries;
create policy "inquiries: insert new" on public.inquiries
  for insert to authenticated
  with check (status = 'new' and (public.is_admin() or owner_id is null)
    and contract_number is null and contract_date is null and not contract_none
    and paid_full is null and paid_full_rest = 0);

-- NaN проходит проверки «больше нуля», поэтому запрещаем его отдельно.
alter table public.inquiries
  add constraint inquiries_tour_price_number check (tour_price <> 'NaN');

-- Номер договора: ДДММГГ-порядковый номер проданного тура за день (Алматы).
create table public.contract_counters (day date primary key, last integer not null);
alter table public.contract_counters enable row level security;
revoke all on public.contract_counters from anon, authenticated;

create function public.assign_contract_number()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Almaty')::date;
  n integer;
begin
  insert into public.contract_counters as c (day, last) values (today, 1)
  on conflict (day) do update set last = c.last + 1
  returning last into n;
  new.contract_number := to_char(today, 'DDMMYY') || '-' || n;
  new.contract_date := today;
  return new;
end;
$$;
revoke execute on function public.assign_contract_number() from public, anon, authenticated;

create trigger inquiries_contract_number
  before update of status on public.inquiries
  for each row
  when (new.status = 'sold' and old.status <> 'sold' and new.contract_number is null)
  execute function public.assign_contract_number();

-- 2. Способы оплаты. Проценты отдельно: менеджер не должен видеть комиссию банка.
create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (trim(name) <> ''),
  bank text not null default '',
  active boolean not null default true
);
create table public.payment_method_rates (
  method_id uuid primary key references public.payment_methods (id) on delete cascade,
  pct numeric(5, 2) not null check (pct >= 0 and pct < 100)
);

-- Два способа из основной спецификации, 7.7.
insert into public.payment_methods (name, bank) values ('Наличные', ''), ('Kaspi Gold', 'Kaspi Bank');
insert into public.payment_method_rates (method_id, pct)
select id, case name when 'Kaspi Gold' then 0.95 else 0 end from public.payment_methods;

-- 3. Платежи -------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null references public.inquiries (id) on delete restrict,
  payer_name text not null check (trim(payer_name) <> ''),
  payer_iin text not null check (payer_iin ~ '^[0-9]{12}$'),
  paid_on date not null,
  amount_kzt numeric(14, 2) not null check (amount_kzt > 0 and amount_kzt <> 'NaN'),
  rate numeric(12, 4) not null check (rate > 0 and rate <> 'NaN'),
  amount_cur numeric(12, 2) not null check (amount_cur > 0 and amount_cur <> 'NaN'),
  method_id uuid not null references public.payment_methods (id),
  status text not null check (status in ('pending', 'confirmed', 'rejected', 'cancelled')),
  reason text,
  reason_seen boolean not null default false,
  receipt_at timestamptz,
  receipt_by uuid,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  create_key uuid not null unique
);
create index payments_inquiry_idx on public.payments (inquiry_id);

create table public.payment_fees (
  payment_id uuid primary key references public.payments (id) on delete cascade,
  pct numeric(5, 2) not null,
  fee_kzt numeric(14, 2) not null
);

create table public.payment_history (
  id bigint generated always as identity primary key,
  inquiry_id uuid not null references public.inquiries (id) on delete restrict,
  changed_at timestamptz not null default now(),
  changed_by uuid not null,
  action text not null,
  old jsonb not null
);

create table public.payment_schedule (
  inquiry_id uuid not null references public.inquiries (id) on delete cascade,
  due_date date not null,
  amount numeric(12, 2) not null check (amount > 0 and amount <> 'NaN'),
  primary key (inquiry_id, due_date)
);

create table public.price_requests (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null references public.inquiries (id) on delete cascade,
  old_price numeric(12, 2) not null,
  new_price numeric(12, 2) not null check (new_price > 0 and new_price <> 'NaN'),
  reason text not null check (trim(reason) <> ''),
  status text not null check (status in ('pending', 'approved', 'rejected')),
  decision_reason text,
  seen boolean not null default false,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
-- Одновременно может быть один запрос на согласовании.
create unique index price_requests_one_pending_idx
  on public.price_requests (inquiry_id) where status = 'pending';

-- 4. Права: читать по RLS, писать только функциями ------------------------------
create function public.can_see_inquiry(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (
    select 1 from public.inquiries where id = p_id and owner_id = (select auth.uid())
  );
$$;
revoke execute on function public.can_see_inquiry(uuid) from public, anon;
grant execute on function public.can_see_inquiry(uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['payment_methods', 'payment_method_rates', 'payments', 'payment_fees',
                           'payment_history', 'payment_schedule', 'price_requests'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

create policy "payment_methods: read" on public.payment_methods
  for select to authenticated using (true);
create policy "payment_method_rates: admin" on public.payment_method_rates
  for select to authenticated using (public.is_admin());
create policy "payments: admin or owner" on public.payments
  for select to authenticated using (public.can_see_inquiry(inquiry_id));
create policy "payment_fees: admin" on public.payment_fees
  for select to authenticated using (public.is_admin());
create policy "payment_history: admin" on public.payment_history
  for select to authenticated using (public.is_admin());
create policy "payment_schedule: admin or owner" on public.payment_schedule
  for select to authenticated using (public.can_see_inquiry(inquiry_id));
create policy "price_requests: admin or owner" on public.price_requests
  for select to authenticated using (public.can_see_inquiry(inquiry_id));

-- 5. Внутренние функции ----------------------------------------------------------
create function public.payment_rest(p_id uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select i.tour_price - coalesce((
    select sum(p.amount_cur) from public.payments p
    where p.inquiry_id = i.id and p.status = 'confirmed'), 0)
  from public.inquiries i where i.id = p_id;
$$;

-- Появился долг: отметка «Оплачено полностью» (и запрос на нее) снимается.
create function public.recheck_paid(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.inquiries set paid_full = null, paid_full_rest = 0
  where id = p_id and paid_full is not null and public.payment_rest(p_id) > paid_full_rest;
$$;

-- Заявка под блокировкой, проданная, с валютой и ценой.
create function public.lock_sold(p_id uuid)
returns public.inquiries language plpgsql security definer set search_path = '' as $$
declare q public.inquiries := public.lock_inquiry(p_id);
begin
  if q.status <> 'sold' or q.tour_currency is null or q.tour_price is null then
    raise exception 'wrong_status';
  end if;
  return q;
end;
$$;

-- Платеж под блокировкой его заявки (сначала заявка, потом платеж: один порядок везде).
create function public.lock_payment(p_payment uuid)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare
  inquiry uuid;
  p public.payments;
begin
  select inquiry_id into inquiry from public.payments where id = p_payment;
  if inquiry is null then raise exception 'no_access'; end if;
  perform public.lock_inquiry(inquiry);
  select * into p from public.payments where id = p_payment for update;
  return p;
end;
$$;

create function public.payment_amounts(p_currency text, p_kzt numeric, p_rate numeric,
                                       out rate numeric, out cur numeric)
language plpgsql immutable set search_path = '' as $$
begin
  rate := case when p_currency = 'KZT' then 1 else p_rate end;
  if p_kzt is null or p_kzt <= 0 then raise exception 'amount_required'; end if;
  if rate is null or rate <= 0 then raise exception 'rate_required'; end if;
  cur := round(p_kzt / rate, 2);
  if cur <= 0 then raise exception 'amount_required'; end if;
end;
$$;

-- 6. Действия ------------------------------------------------------------------------
create function public.add_payment(
  p_key uuid, p_id uuid, p_name text, p_iin text, p_date date,
  p_kzt numeric, p_rate numeric, p_method uuid, p_currency text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  q public.inquiries := public.lock_sold(p_id);
  a record;
  v_pct numeric;
  new_id uuid;
begin
  -- Повтор с тем же ключом возвращает уже созданный платеж, но только если данные те же:
  -- измененная сумма после потерянного ответа не должна молча пропасть.
  select id into new_id from public.payments where create_key = p_key and inquiry_id = p_id;
  if new_id is not null then
    if exists (
      select 1 from public.payments
      where id = new_id and payer_name = trim(p_name) and payer_iin = p_iin and paid_on = p_date
        and amount_kzt = p_kzt and method_id = p_method
        and rate = case when p_currency = 'KZT' then 1 else p_rate end
    ) then
      return new_id;
    end if;
    raise exception 'payment_exists';
  end if;
  if p_currency is distinct from q.tour_currency then raise exception 'currency_changed'; end if;

  if coalesce(trim(p_name), '') = '' then raise exception 'payer_required'; end if;
  if coalesce(p_iin, '') !~ '^[0-9]{12}$' then raise exception 'iin_invalid'; end if;
  if p_date is null or p_date > (now() at time zone 'Asia/Almaty')::date then
    raise exception 'date_invalid';
  end if;
  select r.pct into v_pct from public.payment_methods m
    join public.payment_method_rates r on r.method_id = m.id
    where m.id = p_method and m.active;
  if v_pct is null then raise exception 'method_required'; end if;
  a := public.payment_amounts(q.tour_currency, p_kzt, p_rate);

  insert into public.payments (inquiry_id, payer_name, payer_iin, paid_on, amount_kzt, rate,
                               amount_cur, method_id, status, created_by, create_key)
  values (p_id, trim(p_name), p_iin, p_date, p_kzt, a.rate, a.cur, p_method,
          case when public.is_admin() then 'confirmed' else 'pending' end,
          (select auth.uid()), p_key)
  returning id into new_id;
  insert into public.payment_fees values (new_id, v_pct, round(p_kzt * v_pct / 100, 2));
  return new_id;
end;
$$;

create function public.confirm_payment(p_payment uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.payments;
begin
  if not public.is_admin() then raise exception 'no_access'; end if;
  p := public.lock_payment(p_payment);
  if p.status <> 'pending' then raise exception 'wrong_status'; end if;
  update public.payments set status = 'confirmed' where id = p_payment;
end;
$$;

create function public.reject_payment(p_payment uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.payments;
begin
  if not public.is_admin() then raise exception 'no_access'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  p := public.lock_payment(p_payment);
  if p.status <> 'pending' then raise exception 'wrong_status'; end if;
  update public.payments set status = 'rejected', reason = trim(p_reason) where id = p_payment;
end;
$$;

create function public.cancel_payment(p_payment uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.payments;
begin
  if not public.is_admin() then raise exception 'no_access'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  p := public.lock_payment(p_payment);
  if p.status <> 'confirmed' then raise exception 'wrong_status'; end if;
  insert into public.payment_history (inquiry_id, changed_by, action, old)
  values (p.inquiry_id, (select auth.uid()), 'cancel', to_jsonb(p));
  update public.payments set status = 'cancelled', reason = trim(p_reason) where id = p_payment;
  perform public.recheck_paid(p.inquiry_id);
end;
$$;

create function public.correct_payment(
  p_payment uuid, p_name text, p_iin text, p_date date, p_kzt numeric, p_rate numeric, p_method uuid,
  p_currency text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
  a record;
  v_pct numeric;
  v_currency text;
begin
  if not public.is_admin() then raise exception 'no_access'; end if;
  p := public.lock_payment(p_payment);
  if p.status <> 'confirmed' then raise exception 'wrong_status'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'payer_required'; end if;
  if coalesce(p_iin, '') !~ '^[0-9]{12}$' then raise exception 'iin_invalid'; end if;
  if p_date is null or p_date > (now() at time zone 'Asia/Almaty')::date then
    raise exception 'date_invalid';
  end if;
  -- Способ не менялся: остается ставка на день платежа.
  if p_method = p.method_id then
    select pct into v_pct from public.payment_fees where payment_id = p.id;
  else
    select r.pct into v_pct from public.payment_methods m
      join public.payment_method_rates r on r.method_id = m.id
      where m.id = p_method and m.active;
  end if;
  if v_pct is null then raise exception 'method_required'; end if;
  select tour_currency into v_currency from public.inquiries where id = p.inquiry_id;
  if p_currency is distinct from v_currency then raise exception 'currency_changed'; end if;
  a := public.payment_amounts(v_currency, p_kzt, p_rate);

  insert into public.payment_history (inquiry_id, changed_by, action, old)
  values (p.inquiry_id, (select auth.uid()), 'correct', to_jsonb(p));
  update public.payments
  set payer_name = trim(p_name), payer_iin = p_iin, paid_on = p_date, amount_kzt = p_kzt,
      rate = a.rate, amount_cur = a.cur, method_id = p_method
  where id = p.id;
  update public.payment_fees set pct = v_pct, fee_kzt = round(p_kzt * v_pct / 100, 2)
  where payment_id = p.id;
  perform public.recheck_paid(p.inquiry_id);
end;
$$;

-- «Понятно» на отказе. Только ответственный менеджер.
create function public.ack_payment(p_payment uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.payments := public.lock_payment(p_payment);
begin
  update public.payments set reason_seen = true where id = p.id and status = 'rejected';
end;
$$;

create function public.mark_receipt(p_payment uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.payments := public.lock_payment(p_payment);
begin
  update public.payments set receipt_at = now(), receipt_by = (select auth.uid())
  where id = p.id and receipt_at is null;
end;
$$;

create function public.save_payment_schedule(p_id uuid, p_rows jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_sold(p_id);
  delete from public.payment_schedule where inquiry_id = p_id;
  insert into public.payment_schedule (inquiry_id, due_date, amount)
  select p_id, (r->>'date')::date, (r->>'amount')::numeric from jsonb_array_elements(p_rows) r;
end;
$$;

create function public.mark_paid_full(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare q public.inquiries := public.lock_sold(p_id);
begin
  if public.payment_rest(p_id) > 0 then raise exception 'has_debt'; end if;
  update public.inquiries
  set paid_full = case when public.is_admin() then 'done' else 'requested' end, paid_full_rest = 0
  where id = p_id and paid_full is distinct from 'done';
end;
$$;

create function public.confirm_paid_full(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare q public.inquiries;
begin
  if not public.is_admin() then raise exception 'no_access'; end if;
  q := public.lock_sold(p_id);
  if q.paid_full is distinct from 'requested' then raise exception 'wrong_status'; end if;
  if public.payment_rest(p_id) > 0 then raise exception 'has_debt'; end if;
  update public.inquiries set paid_full = 'done' where id = p_id;
end;
$$;

-- «Закрыть остаток»: только руководитель и только остаток меньше 1 единицы валюты.
create function public.close_rest(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  rest numeric;
begin
  if not public.is_admin() then raise exception 'no_access'; end if;
  perform public.lock_sold(p_id);
  rest := public.payment_rest(p_id);
  if rest <= 0 or rest >= 1 then raise exception 'rest_too_big'; end if;
  update public.inquiries set paid_full = 'done', paid_full_rest = rest where id = p_id;
end;
$$;

-- Менеджер предлагает новую цену, руководитель меняет сразу.
create function public.request_price(p_id uuid, p_price numeric, p_reason text, p_currency text)
returns void language plpgsql security definer set search_path = '' as $$
declare q public.inquiries := public.lock_sold(p_id);
begin
  if p_currency is distinct from q.tour_currency then raise exception 'currency_changed'; end if;
  if p_price is null or p_price <= 0 then raise exception 'price_required'; end if;
  if p_price = q.tour_price then raise exception 'price_same'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  if exists (select 1 from public.price_requests where inquiry_id = p_id and status = 'pending') then
    raise exception 'price_pending';
  end if;
  insert into public.price_requests (inquiry_id, old_price, new_price, reason, status, created_by)
  values (p_id, q.tour_price, p_price, trim(p_reason),
          case when public.is_admin() then 'approved' else 'pending' end, (select auth.uid()));
  if public.is_admin() then
    update public.inquiries set tour_price = p_price where id = p_id;
    perform public.recheck_paid(p_id);
  end if;
end;
$$;

create function public.decide_price(p_request uuid, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.price_requests;
  inquiry uuid;
begin
  if not public.is_admin() then raise exception 'no_access'; end if;
  select inquiry_id into inquiry from public.price_requests where id = p_request;
  if inquiry is null then raise exception 'no_access'; end if;
  perform public.lock_sold(inquiry);
  select * into r from public.price_requests where id = p_request for update;
  if r.status <> 'pending' then raise exception 'wrong_status'; end if;
  if p_approve is null then raise exception 'wrong_status'; end if;
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  update public.price_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      decision_reason = nullif(trim(p_reason), '')
  where id = p_request;
  if p_approve then
    update public.inquiries set tour_price = r.new_price where id = inquiry;
    perform public.recheck_paid(inquiry);
  end if;
end;
$$;

create function public.ack_price(p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare inquiry uuid;
begin
  select inquiry_id into inquiry from public.price_requests where id = p_request;
  if inquiry is null then raise exception 'no_access'; end if;
  perform public.lock_inquiry(inquiry);
  update public.price_requests set seen = true where id = p_request and status = 'rejected';
end;
$$;

-- Смена валюты: новая цена и новый курс каждого действующего платежа одной операцией.
create function public.change_currency(p_id uuid, p_currency text, p_price numeric, p_rates jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  q public.inquiries;
  p public.payments;
  a record;
begin
  if not public.is_admin() then raise exception 'no_access'; end if;
  q := public.lock_sold(p_id);
  if p_currency is null or p_currency not in ('USD', 'EUR', 'KZT') or p_currency = q.tour_currency then
    raise exception 'currency_required';
  end if;
  if p_price is null or p_price <= 0 then raise exception 'price_required'; end if;

  insert into public.payment_history (inquiry_id, changed_by, action, old)
  values (p_id, (select auth.uid()), 'currency',
          jsonb_build_object('currency', q.tour_currency, 'price', q.tour_price, 'payments', (
            select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.payments x
            where x.inquiry_id = p_id), 'schedule', (
            select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.payment_schedule s
            where s.inquiry_id = p_id)));

  -- График был в старой валюте: его суммы дали бы ложную просрочку. Старый остается в истории.
  delete from public.payment_schedule where inquiry_id = p_id;

  for p in select * from public.payments
           where inquiry_id = p_id and status in ('pending', 'confirmed') loop
    a := public.payment_amounts(p_currency, p.amount_kzt, (p_rates->>(p.id::text))::numeric);
    update public.payments set rate = a.rate, amount_cur = a.cur where id = p.id;
  end loop;

  -- Незакрытый запрос цены был в старой валюте.
  update public.price_requests
  set status = 'rejected', decision_reason = 'Изменена валюта тура'
  where inquiry_id = p_id and status = 'pending';
  update public.inquiries
  set tour_currency = p_currency, tour_price = p_price, paid_full = null, paid_full_rest = 0
  where id = p_id;
end;
$$;

create function public.set_contract_none(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_sold(p_id);
  update public.inquiries set contract_none = true where id = p_id;
end;
$$;

create function public.save_payment_method(
  p_method uuid, p_name text, p_bank text, p_pct numeric, p_active boolean
)
returns void language plpgsql security definer set search_path = '' as $$
declare m uuid := p_method;
begin
  if not public.is_admin() then raise exception 'no_access'; end if;
  if coalesce(trim(p_name), '') = '' or p_pct is null or p_pct < 0 or p_pct >= 100 then
    raise exception 'method_invalid';
  end if;
  if exists (select 1 from public.payment_methods
             where lower(name) = lower(trim(p_name)) and id is distinct from p_method) then
    raise exception 'method_exists';
  end if;
  if m is null then
    insert into public.payment_methods (name, bank, active)
    values (trim(p_name), coalesce(trim(p_bank), ''), coalesce(p_active, true))
    returning id into m;
  else
    update public.payment_methods
    set name = trim(p_name), bank = coalesce(trim(p_bank), ''), active = coalesce(p_active, true)
    where id = m;
    if not found then raise exception 'no_access'; end if;
  end if;
  insert into public.payment_method_rates (method_id, pct) values (m, p_pct)
  on conflict (method_id) do update set pct = excluded.pct;
end;
$$;

-- 7. Права на функции -------------------------------------------------------------
revoke execute on function
  public.payment_rest(uuid), public.recheck_paid(uuid), public.lock_sold(uuid),
  public.lock_payment(uuid), public.payment_amounts(text, numeric, numeric),
  public.add_payment(uuid, uuid, text, text, date, numeric, numeric, uuid, text),
  public.confirm_payment(uuid), public.reject_payment(uuid, text), public.cancel_payment(uuid, text),
  public.correct_payment(uuid, text, text, date, numeric, numeric, uuid, text),
  public.ack_payment(uuid), public.mark_receipt(uuid), public.save_payment_schedule(uuid, jsonb),
  public.mark_paid_full(uuid), public.confirm_paid_full(uuid), public.close_rest(uuid),
  public.request_price(uuid, numeric, text, text), public.decide_price(uuid, boolean, text),
  public.ack_price(uuid), public.change_currency(uuid, text, numeric, jsonb),
  public.set_contract_none(uuid),
  public.save_payment_method(uuid, text, text, numeric, boolean)
from public, anon, authenticated;

grant execute on function
  public.add_payment(uuid, uuid, text, text, date, numeric, numeric, uuid, text),
  public.confirm_payment(uuid), public.reject_payment(uuid, text), public.cancel_payment(uuid, text),
  public.correct_payment(uuid, text, text, date, numeric, numeric, uuid, text),
  public.ack_payment(uuid), public.mark_receipt(uuid), public.save_payment_schedule(uuid, jsonb),
  public.mark_paid_full(uuid), public.confirm_paid_full(uuid), public.close_rest(uuid),
  public.request_price(uuid, numeric, text, text), public.decide_price(uuid, boolean, text),
  public.ack_price(uuid), public.change_currency(uuid, text, numeric, jsonb),
  public.set_contract_none(uuid),
  public.save_payment_method(uuid, text, text, numeric, boolean)
to authenticated;
