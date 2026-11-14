-- Подтверждение номера (и почты) одноразовым кодом.

alter table public.profiles
  add column phone text,
  add column phone_verified_at timestamptz;

create table public.verification_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  channel text not null check (channel in ('whatsapp', 'sms', 'email')),
  target text not null,
  -- "<соль>$<sha256(соль:код)>": сам код нигде не хранится.
  code_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  attempts integer not null default 0
);

create index verification_codes_target_idx
  on public.verification_codes (target, expires_at desc);

-- Таблица закрыта для anon и authenticated: RLS включён и ни одной политики,
-- плюс права отозваны. Доступ только с сервера (прямое подключение к базе,
-- см. lib/server-db.ts), не через ключи, доступные браузеру.
alter table public.verification_codes enable row level security;
revoke all on public.verification_codes from anon, authenticated;
