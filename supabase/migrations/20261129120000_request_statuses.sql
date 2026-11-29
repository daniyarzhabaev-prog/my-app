-- Путь заявки, шаг 1: новые поля и статусы new, work, sold, refused.
-- Переходы между статусами появятся отдельной миграцией (шаг 3).

alter table public.inquiries
  add column substatus text,
  add column next_reminder_at timestamptz,
  add column desired_dates text,
  add column taken_at timestamptz,
  add column departure_date date,
  add column tour_currency text,
  add column tour_price numeric(12, 2),
  add column refusal_reason text,
  add column attempt_round integer not null default 1,
  add column create_key uuid;

-- Старые статусы переводим в новые. Сначала снимаем старое ограничение.
alter table public.inquiries drop constraint inquiries_status_check;

update public.inquiries set status = 'work' where status in ('replied', 'offer_sent');
update public.inquiries set status = 'sold' where status = 'booked';
update public.inquiries set status = 'refused', refusal_reason = 'other' where status = 'lost';

alter table public.inquiries
  add constraint inquiries_status_check
    check (status in ('new', 'work', 'sold', 'refused')),
  add constraint inquiries_substatus_check
    check (substatus in ('considering', 'visit', 'no_answer', 'call_back', 'early_booking')),
  add constraint inquiries_tour_currency_check
    check (tour_currency in ('USD', 'EUR')),
  add constraint inquiries_tour_price_check
    check (tour_price > 0),
  add constraint inquiries_refusal_reason_check
    check (refusal_reason in (
      'bought_elsewhere', 'vacation_cancelled', 'changed_mind', 'no_response',
      'irrelevant', 'duplicate', 'other_discount', 'budget', 'unqualified',
      'archive', 'wrong_number', 'other'
    ));

-- «Повторить» не создаёт дубль: один ключ создания на одну заявку.
create unique index inquiries_create_key_idx on public.inquiries (create_key);
