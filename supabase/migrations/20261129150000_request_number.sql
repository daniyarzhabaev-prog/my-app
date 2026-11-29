-- Путь заявки, шаг 4: короткий номер для адреса /requests/{номер}.
-- Уже существующие заявки получают номера автоматически.
alter table public.inquiries
  add column number bigint generated always as identity;

create unique index inquiries_number_idx on public.inquiries (number);
