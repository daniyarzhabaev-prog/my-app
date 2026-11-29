-- Путь заявки, шаг 2: кто что видит и может.
-- Телефон и текст запроса переезжают в отдельную таблицу: RLS действует на строки,
-- а не на колонки, поэтому скрыть их от менеджера до «Взять в работу» можно только так.

create table public.inquiry_contacts (
  inquiry_id uuid primary key references public.inquiries (id) on delete cascade,
  contact text not null default '',
  request_text text not null default ''
);

alter table public.inquiry_contacts enable row level security;
revoke all on public.inquiry_contacts from anon, authenticated;
grant select on public.inquiry_contacts to authenticated;

-- Руководитель видит всё, менеджер только по своей заявке и только после взятия.
-- Политик на изменение нет: строки пишет триггер ниже.
create policy "inquiry_contacts: admin or taken by owner" on public.inquiry_contacts
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.inquiries i
      where i.id = inquiry_id
        and i.owner_id = (select auth.uid())
        and i.status <> 'new'
    )
  );

-- Колонки contact и request_text пока остаются, чтобы старая форма добавляла заявки.
-- Всё записанное в них сразу переносится сюда, а в inquiries остаётся пусто.
-- Сами колонки удалим вместе со старым экраном (шаг 10).
create function public.move_inquiry_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.inquiry_contacts as c (inquiry_id, contact, request_text)
  values (new.id, new.contact, new.request_text)
  on conflict (inquiry_id) do update set
    contact = coalesce(nullif(excluded.contact, ''), c.contact),
    request_text = coalesce(nullif(excluded.request_text, ''), c.request_text);

  update public.inquiries set contact = '', request_text = '' where id = new.id;
  return null;
end;
$$;

revoke execute on function public.move_inquiry_contact() from public, anon, authenticated;

create trigger inquiries_move_contact
  after insert or update of contact, request_text on public.inquiries
  for each row
  when (new.contact <> '' or new.request_text <> '')
  execute function public.move_inquiry_contact();

-- Уже существующие заявки: триггер срабатывает на это обновление и переносит их.
update public.inquiries set contact = contact;

-- Ответственного назначает руководитель, поэтому по умолчанию его нет.
alter table public.inquiries alter column owner_id drop default;

drop policy "inquiries: insert own or admin" on public.inquiries;
drop policy "inquiries: update own or admin" on public.inquiries;
drop policy "inquiries: delete own or admin" on public.inquiries;

-- Менеджер создаёт заявку только без ответственного. Любая заявка начинается с new.
create policy "inquiries: insert new" on public.inquiries
  for insert to authenticated
  with check (status = 'new' and (public.is_admin() or owner_id is null));

-- Прямое изменение остаётся только руководителю (до функций переходов, шаг 3).
create policy "inquiries: admin update" on public.inquiries
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "inquiries: admin delete" on public.inquiries
  for delete to authenticated using (public.is_admin());
